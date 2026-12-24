import { isNil, Store, tryCatch } from '@activepieces/pieces-framework';
import { createHash } from 'crypto';
import { notionApi } from './api';
import { notionClient } from './client';
import type { NotionAuthValue, NotionRecord } from './types';
import { notionUtils, type NotionCheckpoint } from './utils';

async function test({
  auth,
  databaseId,
  timestamp,
}: PollParams): Promise<unknown[]> {
  const items = await notionApi.listNewestDatabaseItems({
    client: notionClient.create({ auth }),
    databaseId,
    timestamp,
  });
  return items.slice(0, SAMPLE_SIZE).map(notionUtils.enrichPage);
}

async function onEnable({
  auth,
  databaseId,
  timestamp,
  store,
  isRepublish,
}: PollParams & {
  store: Store;
  isRepublish: boolean | undefined;
}): Promise<void> {
  if (isRepublish && !isNil(await loadCheckpoint({ store }))) {
    return;
  }
  const client = notionClient.create({ auth });
  const newest = (
    await notionApi.listNewestDatabaseItems({ client, databaseId, timestamp })
  ).map((item) => toItem({ item, timestamp }));
  if (newest.length === 0) {
    await store.put(CHECKPOINT_KEY, {
      since: startOfPreviousMinute(),
      seen: [],
    });
    return;
  }
  const newestTime = Math.max(...newest.map((item) => item.time));
  const sameMinute = await notionApi.readDatabaseItems({
    client,
    databaseId,
    timestamp,
    since: newestTime,
    cursor: undefined,
    maxPages: MAX_PAGES_PER_CHECK,
  });
  if (!isNil(sameMinute.cursor)) {
    await store.put(CHECKPOINT_KEY, { since: newestTime + 60000, seen: [] });
    return;
  }
  await store.put(
    CHECKPOINT_KEY,
    notionUtils.startCheckpoint({
      items: [
        ...newest,
        ...sameMinute.items.map((item) => toItem({ item, timestamp })),
      ],
    })
  );
}

async function run({
  auth,
  databaseId,
  timestamp,
  store,
}: PollParams & { store: Store }): Promise<unknown[]> {
  const checkpoint = await loadCheckpoint({ store });
  if (isNil(checkpoint)) {
    await onEnable({ auth, databaseId, timestamp, store, isRepublish: false });
    return [];
  }
  const client = notionClient.create({ auth });
  const read = await readFrom({ client, databaseId, timestamp, checkpoint });
  const { fresh, next } = notionUtils.advanceCheckpoint({
    checkpoint,
    items: read.items.map((item) => toItem({ item, timestamp })),
  });
  await store.put(CHECKPOINT_KEY, {
    ...next,
    ...(isNil(read.cursor)
      ? {}
      : { resume: { cursor: read.cursor, since: read.since } }),
  });
  return fresh.map((item) => notionUtils.enrichPage(item.data));
}

async function readFrom({
  client,
  databaseId,
  timestamp,
  checkpoint,
}: {
  client: ReturnType<typeof notionClient.create>;
  databaseId: string;
  timestamp: Timestamp;
  checkpoint: DatabaseCheckpoint;
}): Promise<{
  items: NotionRecord[];
  cursor: string | undefined;
  since: number;
}> {
  const resume = checkpoint.resume;
  if (!isNil(resume)) {
    const { data: resumed } = await tryCatch(() =>
      notionApi.readDatabaseItems({
        client,
        databaseId,
        timestamp,
        since: resume.since,
        cursor: resume.cursor,
        maxPages: MAX_PAGES_PER_CHECK,
      })
    );
    if (!isNil(resumed)) {
      return { ...resumed, since: resume.since };
    }
  }
  const read = await notionApi.readDatabaseItems({
    client,
    databaseId,
    timestamp,
    since: checkpoint.since,
    cursor: undefined,
    maxPages: MAX_PAGES_PER_CHECK,
  });
  return { ...read, since: checkpoint.since };
}

async function loadCheckpoint({
  store,
}: {
  store: Store;
}): Promise<DatabaseCheckpoint | null> {
  const saved = await store.get<DatabaseCheckpoint>(CHECKPOINT_KEY);
  if (!isNil(saved)) {
    return saved;
  }
  const legacy = await store.get<string>(LEGACY_KEY);
  if (typeof legacy !== 'string' || !legacy.includes('|')) {
    return null;
  }
  return { since: Number(legacy.split('|')[1]) + 1, seen: [] };
}

function toItem({
  item,
  timestamp,
}: {
  item: NotionRecord;
  timestamp: Timestamp;
}): { key: string; time: number; data: NotionRecord } {
  const time = Date.parse(item[timestamp] ?? '');
  if (timestamp === 'created_time') {
    return { key: item.id, time, data: item };
  }
  return { key: `${item.id}|${fingerprint({ item })}`, time, data: item };
}

function fingerprint({ item }: { item: NotionRecord }): string {
  const editable = Object.entries(item.properties ?? {})
    .filter(([, property]) => !UNCOMPARED_TYPES.includes(property.type ?? ''))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, property]) =>
      property.type === 'files'
        ? [
            name,
            (property.files ?? []).map((file: NotionFile) => [
              file.name,
              file.external?.url,
            ]),
          ]
        : [name, property]
    );
  return createHash('sha1')
    .update(JSON.stringify(editable))
    .digest('hex')
    .slice(0, 12);
}

function startOfPreviousMinute(): number {
  const now = Date.now();
  return now - (now % 60000) - 60000;
}

export const notionDatabasePolling = { test, onEnable, run };

const CHECKPOINT_KEY = 'checkpoint';
const LEGACY_KEY = 'lastItem';
const SAMPLE_SIZE = 5;
const MAX_PAGES_PER_CHECK = 10;
const UNCOMPARED_TYPES = [
  'formula',
  'rollup',
  'created_time',
  'created_by',
  'last_edited_time',
  'last_edited_by',
  'unique_id',
  'button',
];

type Timestamp = 'created_time' | 'last_edited_time';

type NotionFile = { name?: string; external?: { url?: string } };

type PollParams = {
  auth: NotionAuthValue;
  databaseId: string;
  timestamp: Timestamp;
};

type DatabaseCheckpoint = NotionCheckpoint & {
  resume?: { cursor: string; since: number };
};
