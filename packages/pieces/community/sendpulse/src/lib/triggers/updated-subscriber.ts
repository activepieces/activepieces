import { createHash } from 'crypto';
import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, isNil, MarkdownVariant, OutputSchema, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { isRateLimitError, isRecord, parseMailingListId, sendpulseApiCall, SendPulseAuthProps, sendpulseErrorStatus } from '../common/client';
import { mailingListDropdown } from '../common/props';

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function hashOf(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, HASH_LENGTH);
}

async function fetchPage({ auth, listId, limit, offset, deadline }: PageRequest & { auth: SendPulseAuthProps; listId: string; deadline?: number }): Promise<unknown[]> {
  const response = await sendpulseApiCall<unknown>({
    method: HttpMethod.GET,
    auth,
    resourceUri: `/addressbooks/${listId}/emails`,
    query: { limit, offset },
    operation: 'list mailing list contacts',
    deadline,
  });
  if (!Array.isArray(response)) {
    throw new Error(`SendPulse list mailing list contacts returned an unexpected response: ${JSON.stringify(response).slice(0, 300)}`);
  }
  return response;
}

function isRetryable(error: unknown): boolean {
  const status = sendpulseErrorStatus(error);
  return isRateLimitError(error) || (status !== null && status >= 500);
}

async function waitForNextBatch({ sentAt }: { sentAt: number }): Promise<void> {
  const remaining = Math.max(0, sentAt + BATCH_INTERVAL_MS - Date.now());
  await new Promise((resolve) => setTimeout(resolve, remaining));
}

async function fetchBatch({ auth, listId, requests, deadline }: { auth: SendPulseAuthProps; listId: string; requests: PageRequest[]; deadline: number }): Promise<{ pages: unknown[][]; sentAt: number }> {
  const sentAt = Date.now();
  const settled = await Promise.allSettled(requests.map((request) => fetchPage({ auth, listId, deadline, ...request })));
  const failures = settled.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));
  if (failures.length === 0) {
    return { pages: settled.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])), sentAt };
  }
  const fatal = failures.find((reason) => !isRetryable(reason));
  if (fatal !== undefined) {
    throw fatal;
  }
  await waitForNextBatch({ sentAt: Date.now() });
  const retriedAt = Date.now();
  const pages = await Promise.all(settled.map((result, index) => (result.status === 'fulfilled' ? result.value : fetchPage({ auth, listId, deadline, ...requests[index] }))));
  return { pages, sentAt: retriedAt };
}

function dedupeByEmail(contacts: Record<string, unknown>[]): Record<string, unknown>[] {
  const keyed = contacts.map((contact, index): [string, Record<string, unknown>] => {
    const email = contact['email'];
    return [typeof email === 'string' ? email.toLowerCase() : `#${index}`, contact];
  });
  return [...new Map(keyed).values()];
}

async function fetchAllContacts({ auth, listId }: { auth: SendPulseAuthProps; listId: string }): Promise<Record<string, unknown>[]> {
  const deadline = Date.now() + READ_BUDGET_MS;
  let { pages } = await fetchBatch({ auth, listId, deadline, requests: [{ limit: PAGE_SIZE, offset: 0 }] });
  let sentAt = Date.now();
  while (pages[pages.length - 1].length === PAGE_SIZE && pages.length < MAX_PAGES) {
    await waitForNextBatch({ sentAt });
    const pagesRead = pages.length;
    const count = Math.min(PAGES_PER_BATCH, MAX_PAGES - pagesRead);
    const requests = Array.from({ length: count }, (_, index) => ({ limit: PAGE_SIZE, offset: (pagesRead + index) * PAGE_SIZE }));
    const batch = await fetchBatch({ auth, listId, deadline, requests });
    pages = [...pages, ...batch.pages];
    sentAt = batch.sentAt;
  }
  if (pages[pages.length - 1].length === PAGE_SIZE) {
    await waitForNextBatch({ sentAt });
    const beyondLimit = await fetchBatch({ auth, listId, deadline, requests: [{ limit: 1, offset: MAX_PAGES * PAGE_SIZE }] });
    if (beyondLimit.pages[0].length > 0) {
      throw new Error(`Mailing list ${listId} has more than ${MAX_PAGES * PAGE_SIZE} contacts, which is more than the Updated Subscriber trigger can track (its snapshot must stay under the ${STORE_LIMIT_KB} KB trigger storage limit).`);
    }
  }
  return dedupeByEmail(pages.flat().filter(isRecord));
}

function buildSnapshot({ listId, contacts }: { listId: string; contacts: Record<string, unknown>[] }): Snapshot {
  const serialized = contacts.flatMap((contact) => {
    const email = contact['email'];
    if (typeof email !== 'string') {
      return [];
    }
    const pair: [string, string] = [email.toLowerCase(), canonicalJson(contact)];
    return [pair];
  });
  const full: Snapshot = { listId, mode: 'full', entries: Object.fromEntries(serialized) };
  if (snapshotBytes(full) <= MAX_SNAPSHOT_BYTES) {
    return full;
  }
  const hashed: Snapshot = { listId, mode: 'hash', entries: Object.fromEntries(serialized.map(([email, json]) => [email, hashOf(json)])) };
  if (snapshotBytes(hashed) > MAX_SNAPSHOT_BYTES) {
    throw new Error(`Mailing list ${listId} has too many contacts (${serialized.length}) for the Updated Subscriber trigger: its change snapshot would exceed the ${STORE_LIMIT_KB} KB trigger storage limit. Use a smaller mailing list.`);
  }
  return hashed;
}

function keepMissingOnce({ previous, current }: { previous: Snapshot; current: Snapshot }): Snapshot {
  const alreadyKept = new Set(previous.keptMissing ?? []);
  const missing = Object.keys(previous.entries).filter((email) => current.entries[email] === undefined && !alreadyKept.has(email));
  if (missing.length === 0 || missing.length > MAX_KEPT_MISSING || previous.mode !== current.mode) {
    return current;
  }
  const kept = Object.fromEntries(missing.map((email) => [email, previous.entries[email]]));
  const snapshot: Snapshot = { ...current, entries: { ...current.entries, ...kept }, keptMissing: missing };
  return snapshotBytes(snapshot) <= MAX_SNAPSHOT_BYTES ? snapshot : current;
}

function snapshotBytes(snapshot: Snapshot): number {
  return Buffer.byteLength(JSON.stringify(snapshot), 'utf8');
}

function isSnapshot(value: unknown): value is Snapshot {
  return isRecord(value) && typeof value['listId'] === 'string' && (value['mode'] === 'full' || value['mode'] === 'hash') && isRecord(value['entries']);
}

function detectChanges({ previous, current }: { previous: Record<string, unknown>; current: Record<string, unknown> }): Record<string, { from: unknown; to: unknown }> {
  const keys = [...new Set([...Object.keys(previous), ...Object.keys(current)])];
  return Object.fromEntries(
    keys
      .filter((key) => canonicalJson(previous[key]) !== canonicalJson(current[key]))
      .map((key) => [key, { from: previous[key] ?? null, to: current[key] ?? null }]),
  );
}

function parseStored(json: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(json);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function diffSnapshots({ previous, contacts, listId }: { previous: Snapshot; contacts: Record<string, unknown>[]; listId: string }) {
  const updatedAt = new Date().toISOString();
  return contacts.flatMap((current) => {
    const email = current['email'];
    if (typeof email !== 'string') {
      return [];
    }
    const stored = previous.entries[email.toLowerCase()];
    if (typeof stored !== 'string') {
      return [];
    }
    const json = canonicalJson(current);
    const currentHash = hashOf(json);
    const unchanged = previous.mode === 'full' ? stored === json : stored === currentHash;
    if (unchanged) {
      return [];
    }
    const previousData = previous.mode === 'full' ? parseStored(stored) : null;
    return [{
      id: `${email}_${previous.mode === 'full' ? hashOf(stored) : stored}_${currentHash}`,
      email,
      mailingListId: listId,
      previousData,
      currentData: current,
      updatedAt,
      changes: previousData ? detectChanges({ previous: previousData, current }) : {},
    }];
  });
}

const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const PAGES_PER_BATCH = 5;
const BATCH_INTERVAL_MS = 1000;
const READ_BUDGET_MS = 45000;
const MAX_KEPT_MISSING = 100;
const HASH_LENGTH = 16;
const STORE_LIMIT_KB = 512;
const MAX_SNAPSHOT_BYTES = 400 * 1024;
const SNAPSHOT_KEY = 'subscribers_snapshot';

const sampleData = {
  id: 'updated-user@example.com_9b1e4c7a2d5f8e03_3f2a9c1d7e5b4a60',
  email: 'updated-user@example.com',
  mailingListId: '123456',
  previousData: {
    email: 'updated-user@example.com',
    status: 0,
    status_explain: 'New',
    variables: { phone: '+1234567890', name: 'John' },
  },
  currentData: {
    email: 'updated-user@example.com',
    status: 0,
    status_explain: 'New',
    variables: { phone: '+0987654321', name: 'John Updated' },
  },
  updatedAt: '2023-06-01T12:30:00.000Z',
  changes: {
    variables: {
      from: { phone: '+1234567890', name: 'John' },
      to: { phone: '+0987654321', name: 'John Updated' },
    },
  },
};

const outputSchema: OutputSchema = {
  fields: [
    { key: 'id', label: 'Event ID' },
    { key: 'email', label: 'Email', format: 'email' },
    { key: 'mailingListId', label: 'Mailing List ID' },
    { key: 'previousData', label: 'Previous Data' },
    { key: 'currentData', label: 'Current Data' },
    { key: 'changes', label: 'Changed Fields', dynamicKey: true },
    { key: 'updatedAt', label: 'Detected At', format: 'datetime' },
  ],
};

export const updatedSubscriberTrigger = createTrigger({
  auth: sendpulseAuth,
  name: 'updated_subscriber',
  classification: 'READ',
  displayName: 'Updated Subscriber',
  description: 'Fires when a subscriber\'s details change in the mailing list.',
  aiMetadata: {
    description: 'Polls the selected SendPulse mailing list (address book) and fires when an existing subscriber\'s details or variables change between checks. Each event represents one changed contact and includes the previous data, current data, and a diff of the changed fields (previous data is null for very large lists).',
  },
  type: TriggerStrategy.POLLING,
  props: {
    mailingListId: mailingListDropdown,
    info: Property.MarkDown({
      value: 'Checks the list on a schedule. Turning on the trigger records the current subscribers; later checks fire on changes. Works with lists of up to 5,000 contacts.',
      variant: MarkdownVariant.INFO,
    }),
  },
  outputSchema,
  async onEnable(context) {
    const listId = parseMailingListId(context.propsValue.mailingListId);
    const existing = await context.store.get<unknown>(SNAPSHOT_KEY);
    if (context.isRepublish && isSnapshot(existing) && existing.listId === listId) {
      return;
    }
    const contacts = await fetchAllContacts({ auth: context.auth.props, listId });
    await context.store.put(SNAPSHOT_KEY, buildSnapshot({ listId, contacts }));
    await context.store.delete('subscribers_cache');
    await context.store.delete('mailing_list_id');
  },

  async onDisable(context) {
    if (context.isRepublish) {
      return;
    }
    await context.store.delete(SNAPSHOT_KEY);
    await context.store.delete('subscribers_cache');
    await context.store.delete('mailing_list_id');
    await context.store.delete('last_check');
  },

  async run(context) {
    const listId = parseMailingListId(context.propsValue.mailingListId);
    const previous = await context.store.get<unknown>(SNAPSHOT_KEY);
    const contacts = await fetchAllContacts({ auth: context.auth.props, listId });
    const snapshot = buildSnapshot({ listId, contacts });
    if (isNil(previous) || !isSnapshot(previous) || previous.listId !== listId) {
      await context.store.put(SNAPSHOT_KEY, snapshot);
      return [];
    }
    const changes = diffSnapshots({ previous, contacts, listId });
    await context.store.put(SNAPSHOT_KEY, keepMissingOnce({ previous, current: snapshot }));
    return changes;
  },

  async test(context) {
    const listId = parseMailingListId(context.propsValue.mailingListId);
    const page = await fetchPage({ auth: context.auth.props, listId, limit: 5, offset: 0 });
    const recent = page.filter(isRecord).map((contact) => ({
      id: `${String(contact['email'])}_test`,
      email: contact['email'],
      mailingListId: listId,
      previousData: contact,
      currentData: contact,
      updatedAt: new Date().toISOString(),
      changes: {},
    }));
    return recent.length > 0 ? recent : [sampleData];
  },

  sampleData,
});

type SnapshotMode = 'full' | 'hash';

type Snapshot = {
  listId: string;
  mode: SnapshotMode;
  entries: Record<string, unknown>;
  keptMissing?: string[];
};

type PageRequest = {
  limit: number;
  offset: number;
};
