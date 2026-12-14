import { OutputSchema } from '@activepieces/pieces-framework';
import { DenserAiAuthValue, DenserAiConversation, DenserAiListFilters, denserAiClient } from '../common/client';

const PAGE_SIZE = 100;
const MAX_SCAN_PAGES = 100;
const MAX_ITEMS_PER_POLL = 500;
const SCAN_BUDGET_MS = 25_000;

function timestampOf({ conversation, field }: { conversation: DenserAiConversation; field: PollField }): number | undefined {
  const value = conversation[field];
  if (value === null) {
    return undefined;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function seenKey({ conversation, config }: { conversation: DenserAiConversation; config: PollConfig }): string {
  return config.keyIncludesTimestamp ? `${conversation.id}|${conversation[config.field] ?? ''}` : conversation.id;
}

function byTimestamp({ config }: { config: PollConfig }) {
  return (a: DenserAiConversation, b: DenserAiConversation): number =>
    (timestampOf({ conversation: a, field: config.field }) ?? 0) - (timestampOf({ conversation: b, field: config.field }) ?? 0);
}

async function fetchPage({
  config,
  cursor,
  sortOrder,
  createdAfter,
}: {
  config: PollConfig;
  cursor: string | undefined;
  sortOrder: 'asc' | 'desc';
  createdAfter?: string;
}) {
  return denserAiClient.listConversations({
    auth: config.auth,
    filters: {
      includeMessages: false,
      ...config.filters,
      sortBy: config.field,
      sortOrder,
      createdAfter,
      limit: PAGE_SIZE,
      cursor,
    },
  });
}

function isFresh({ conversation, config, state }: { conversation: DenserAiConversation; config: PollConfig; state: PollState }): boolean {
  const ts = timestampOf({ conversation, field: config.field });
  if (ts === undefined || ts < state.watermark) {
    return false;
  }
  return ts > state.watermark || !state.seenIds.includes(seenKey({ conversation, config }));
}

function advance({ config, state, emitted }: { config: PollConfig; state: PollState; emitted: DenserAiConversation[] }): PollState {
  let watermark = state.watermark;
  for (const conversation of emitted) {
    const ts = timestampOf({ conversation, field: config.field });
    if (ts !== undefined && ts > watermark) {
      watermark = ts;
    }
  }
  const keys = new Set(watermark === state.watermark ? state.seenIds : []);
  for (const conversation of emitted) {
    if (timestampOf({ conversation, field: config.field }) === watermark) {
      keys.add(seenKey({ conversation, config }));
    }
  }
  return { watermark, seenIds: [...keys] };
}

function pageBounds({ config, conversations }: { config: PollConfig; conversations: DenserAiConversation[] }): PageBounds {
  let low: number | undefined;
  let high: number | undefined;
  for (const conversation of conversations) {
    const ts = timestampOf({ conversation, field: config.field });
    if (ts !== undefined) {
      low = low === undefined || ts < low ? ts : low;
      high = high === undefined || ts > high ? ts : high;
    }
  }
  return { low, high };
}

function outOfBudget({ page, startedAt }: { page: number; startedAt: number }): boolean {
  return page + 1 >= MAX_SCAN_PAGES || Date.now() - startedAt > SCAN_BUDGET_MS;
}

async function pollForward({ config, state }: { config: PollConfig; state: PollState }): Promise<PollResult> {
  const fresh: DenserAiConversation[] = [];
  const freshKeys = new Set<string>();
  const startedAt = Date.now();
  let after = state.watermark > 0 ? state.watermark - 1 : undefined;
  let cursor: string | undefined;
  for (let page = 0; fresh.length < MAX_ITEMS_PER_POLL; page++) {
    const createdAfter = after === undefined ? undefined : new Date(after).toISOString();
    const result = await fetchPage({ config, cursor, sortOrder: 'asc', createdAfter });
    for (const conversation of [...result.conversations].sort(byTimestamp({ config }))) {
      const key = seenKey({ conversation, config });
      if (fresh.length < MAX_ITEMS_PER_POLL && !freshKeys.has(key) && isFresh({ conversation, config, state })) {
        freshKeys.add(key);
        fresh.push(conversation);
      }
    }
    if (!result.has_more || result.next_cursor === null || outOfBudget({ page, startedAt })) {
      break;
    }
    const { low, high } = pageBounds({ config, conversations: result.conversations });
    if (low === undefined || high === undefined || low === high) {
      if (result.next_cursor === cursor) {
        break;
      }
      cursor = result.next_cursor;
    } else {
      after = high - 1;
      cursor = undefined;
    }
  }
  const items = [...fresh].sort(byTimestamp({ config }));
  return { items, state: advance({ config, state, emitted: items }) };
}

async function pollDescending({ config, state }: { config: PollConfig; state: PollState }): Promise<PollResult> {
  const backfill = state.backfill;
  const read: DenserAiConversation[] = [];
  const readKeys = new Set<string>();
  const startedAt = Date.now();
  let cursor = backfill?.cursor;
  let ceiling = backfill?.ceiling;
  let ceilingKeys = backfill ? [...backfill.ceilingKeys] : [];
  let floor = backfill?.floor;
  let floorKeys = backfill ? [...backfill.floorKeys] : [];
  let stoppedAt: string | undefined;
  for (let page = 0; ; page++) {
    const result = await fetchPage({ config, cursor, sortOrder: 'desc' });
    let reachedOld = false;
    for (const conversation of result.conversations) {
      const ts = timestampOf({ conversation, field: config.field });
      if (ts === undefined) {
        continue;
      }
      if (ts < state.watermark) {
        reachedOld = true;
        break;
      }
      const key = seenKey({ conversation, config });
      if (backfill !== undefined && (ts > backfill.ceiling || backfill.floorKeys.includes(key))) {
        continue;
      }
      if (ceiling === undefined || ts > ceiling) {
        ceiling = ts;
        ceilingKeys = [];
      }
      if (ts === ceiling && !ceilingKeys.includes(key)) {
        ceilingKeys.push(key);
      }
      if (floor === undefined || ts < floor) {
        floor = ts;
        floorKeys = [];
      }
      if (ts === floor && !floorKeys.includes(key)) {
        floorKeys.push(key);
      }
      if (!readKeys.has(key) && isFresh({ conversation, config, state })) {
        readKeys.add(key);
        read.push(conversation);
      }
    }
    if (reachedOld || !result.has_more || result.next_cursor === null) {
      break;
    }
    const { low, high } = pageBounds({ config, conversations: result.conversations });
    const next = low === undefined || low === high ? result.next_cursor : new Date(low + 1).toISOString();
    if (next === cursor) {
      break;
    }
    cursor = next;
    const full = read.length > MAX_ITEMS_PER_POLL - PAGE_SIZE;
    if (full || outOfBudget({ page, startedAt })) {
      stoppedAt = cursor;
      break;
    }
  }
  const items = [...read].sort(byTimestamp({ config }));
  if (stoppedAt !== undefined && ceiling !== undefined && floor !== undefined) {
    return {
      items,
      state: { watermark: state.watermark, seenIds: state.seenIds, backfill: { cursor: stoppedAt, ceiling, ceilingKeys, floor, floorKeys } },
    };
  }
  if (ceiling === undefined) {
    return { items, state: { watermark: state.watermark, seenIds: state.seenIds } };
  }
  const seenIds = ceiling === state.watermark ? [...new Set([...state.seenIds, ...ceilingKeys])] : ceilingKeys;
  return { items, state: { watermark: ceiling, seenIds } };
}

async function pollConversations({ config, state }: { config: PollConfig; state: PollState }): Promise<PollResult> {
  return config.field === 'createdAt' ? pollForward({ config, state }) : pollDescending({ config, state });
}

function isBackfill(value: unknown): value is Backfill {
  return (
    typeof value === 'object' &&
    value !== null &&
    'cursor' in value &&
    typeof value.cursor === 'string' &&
    'ceiling' in value &&
    typeof value.ceiling === 'number' &&
    'ceilingKeys' in value &&
    Array.isArray(value.ceilingKeys) &&
    'floor' in value &&
    typeof value.floor === 'number' &&
    'floorKeys' in value &&
    Array.isArray(value.floorKeys)
  );
}

function isPollState(value: unknown): value is PollState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'watermark' in value &&
    typeof value.watermark === 'number' &&
    'seenIds' in value &&
    Array.isArray(value.seenIds) &&
    (!('backfill' in value) || value.backfill === undefined || isBackfill(value.backfill))
  );
}

async function baselineState({ config }: { config: PollConfig }): Promise<PollState> {
  const first = await fetchPage({ config, cursor: undefined, sortOrder: 'desc' });
  const newest = first.conversations.reduce<number | undefined>((max, conversation) => {
    const ts = timestampOf({ conversation, field: config.field });
    return ts !== undefined && (max === undefined || ts > max) ? ts : max;
  }, undefined);
  const read = [...first.conversations];
  let result = first;
  for (let page = 1; page < MAX_SCAN_PAGES && newest !== undefined; page++) {
    const last = result.conversations[result.conversations.length - 1];
    const lastTs = last === undefined ? undefined : timestampOf({ conversation: last, field: config.field });
    if (lastTs !== newest || !result.has_more || result.next_cursor === null) {
      break;
    }
    result = await fetchPage({ config, cursor: result.next_cursor, sortOrder: 'desc' });
    read.push(...result.conversations);
  }
  return advance({ config, state: { watermark: 0, seenIds: [] }, emitted: read });
}

async function enableState<T>({
  store,
  key,
  scope,
  isState,
  seed,
}: {
  store: { get: (key: string) => Promise<unknown>; put: (key: string, value: T | string) => Promise<unknown> };
  key: string;
  scope: string;
  isState: (value: unknown) => boolean;
  seed: () => Promise<T>;
}): Promise<void> {
  const scopeKey = `${key}_scope`;
  const storedScope = await store.get(scopeKey);
  const sameScope = storedScope === null || storedScope === undefined || storedScope === scope;
  if (!sameScope || !isState(await store.get(key))) {
    await store.put(key, await seed());
  }
  await store.put(scopeKey, scope);
}

const conversationFields: OutputSchemaFields = [
  { key: 'id', label: 'Conversation ID' },
  { key: 'title', label: 'Title' },
  { key: 'status', label: 'Status' },
  { key: 'clientType', label: 'Client Type' },
  { key: 'userId', label: 'User ID' },
  { key: 'currentAgent', label: 'Current Agent' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
  {
    key: 'lastMessage',
    label: 'Last Message',
    children: [
      { key: 'content', label: 'Content' },
      { key: 'role', label: 'Role' },
      { key: 'createdAt', label: 'Created At', format: 'datetime' },
    ],
  },
];

const messagesField: OutputSchemaFields[number] = {
  key: 'messages',
  label: 'Messages',
  listItems: [
    { key: 'id', label: 'Message ID' },
    { key: 'role', label: 'Role' },
    { key: 'content', label: 'Content' },
    { key: 'createdAt', label: 'Created At', format: 'datetime' },
    { key: 'userFeedback', label: 'User Feedback' },
  ],
};

export const conversationPoller = { poll: pollConversations, baseline: baselineState, isState: isPollState, enableState };

export const conversationOutputFields = conversationFields;

export const conversationMessagesField = messagesField;

export type PollField = 'createdAt' | 'updatedAt';

export type PollState = { watermark: number; seenIds: string[]; backfill?: Backfill };

export type PollResult = { items: DenserAiConversation[]; state: PollState };

type PageBounds = { low: number | undefined; high: number | undefined };

type Backfill = { cursor: string; ceiling: number; ceilingKeys: string[]; floor: number; floorKeys: string[] };

export type PollConfig = {
  auth: DenserAiAuthValue;
  field: PollField;
  keyIncludesTimestamp: boolean;
  filters: Pick<DenserAiListFilters, 'clientType' | 'status' | 'includeMessages'>;
};

type OutputSchemaFields = OutputSchema['fields'];
