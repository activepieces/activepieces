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

async function fetchPage({ config, cursor }: { config: PollConfig; cursor: string | undefined }) {
  return denserAiClient.listConversations({
    auth: config.auth,
    filters: {
      includeMessages: false,
      ...config.filters,
      sortBy: config.field,
      sortOrder: 'desc',
      limit: PAGE_SIZE,
      cursor,
    },
  });
}

async function collectNew({ config, state }: { config: PollConfig; state: PollState }): Promise<ScanResult> {
  const seen = new Set(state.seenIds);
  const fresh: DenserAiConversation[] = [];
  const freshKeys = new Set<string>();
  const startedAt = Date.now();
  let newestPage: DenserAiConversation[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_SCAN_PAGES; page++) {
    if (page > 0 && Date.now() - startedAt > SCAN_BUDGET_MS) {
      return { fresh: [], overflow: true, newestPage };
    }
    const result = await fetchPage({ config, cursor });
    if (page === 0) {
      newestPage = result.conversations;
    }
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
      if (ts === state.watermark && seen.has(key)) {
        continue;
      }
      if (!freshKeys.has(key)) {
        freshKeys.add(key);
        fresh.push(conversation);
        if (fresh.length > MAX_ITEMS_PER_POLL) {
          fresh.shift();
        }
      }
    }
    if (reachedOld || !result.has_more || result.next_cursor === null) {
      return { fresh, overflow: false, newestPage };
    }
    cursor = result.next_cursor;
  }
  return { fresh: [], overflow: true, newestPage };
}

function nextState({ config, state, fresh }: { config: PollConfig; state: PollState; fresh: DenserAiConversation[] }): PollState {
  let watermark = state.watermark;
  for (const conversation of fresh) {
    const ts = timestampOf({ conversation, field: config.field });
    if (ts !== undefined && ts > watermark) {
      watermark = ts;
    }
  }
  const keys = new Set(watermark === state.watermark ? state.seenIds : []);
  for (const conversation of fresh) {
    if (timestampOf({ conversation, field: config.field }) === watermark) {
      keys.add(seenKey({ conversation, config }));
    }
  }
  return { watermark, seenIds: [...keys] };
}

function isPollState(value: unknown): value is PollState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'watermark' in value &&
    typeof value.watermark === 'number' &&
    'seenIds' in value &&
    Array.isArray(value.seenIds)
  );
}

async function pollConversations({
  config,
  state,
}: {
  config: PollConfig;
  state: PollState;
}): Promise<PollResult> {
  const { fresh, overflow, newestPage } = await collectNew({ config, state });
  if (overflow) {
    return { items: [], state: nextState({ config, state: { watermark: 0, seenIds: [] }, fresh: newestPage }), skippedBacklog: true };
  }
  const items = [...fresh]
    .sort((a, b) => (timestampOf({ conversation: a, field: config.field }) ?? 0) - (timestampOf({ conversation: b, field: config.field }) ?? 0))
    .slice(0, MAX_ITEMS_PER_POLL);
  return { items, state: nextState({ config, state, fresh: items }), skippedBacklog: false };
}

async function baselineState({ config }: { config: PollConfig }): Promise<PollState> {
  const first = await fetchPage({ config, cursor: undefined });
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
    result = await fetchPage({ config, cursor: result.next_cursor });
    read.push(...result.conversations);
  }
  return nextState({ config, state: { watermark: 0, seenIds: [] }, fresh: read });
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

export const SKIPPED_BACKLOG_MESSAGE =
  'Denser.ai had more conversations to check than this check could read in time (about 25 seconds of paging), so this check skipped them and the trigger now continues from the newest conversation. No runs were started for the skipped conversations.';

export const conversationPoller = { poll: pollConversations, baseline: baselineState, isState: isPollState, enableState };

export const conversationOutputFields = conversationFields;

export const conversationMessagesField = messagesField;

export type PollField = 'createdAt' | 'updatedAt';

export type PollState = { watermark: number; seenIds: string[] };

export type PollResult = { items: DenserAiConversation[]; state: PollState; skippedBacklog: boolean };

type ScanResult = { fresh: DenserAiConversation[]; overflow: boolean; newestPage: DenserAiConversation[] };

export type PollConfig = {
  auth: DenserAiAuthValue;
  field: PollField;
  keyIncludesTimestamp: boolean;
  filters: Pick<DenserAiListFilters, 'clientType' | 'status' | 'includeMessages'>;
};

type OutputSchemaFields = OutputSchema['fields'];
