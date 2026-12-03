import { createHash, randomUUID } from 'crypto';
import dayjs from 'dayjs';
import { isNil, Store, tryCatch } from '@activepieces/pieces-framework';

async function load({
  store,
}: {
  store: Store;
}): Promise<NotionCheckpoint | null> {
  const stored = await store.get<StoredCheckpoint>(CHECKPOINT_KEY);
  if (isNil(stored)) {
    return null;
  }
  const extraParts = await Promise.all(
    extraPartKeys(stored.extraSeen).map((key) =>
      store.get<Record<string, string>>(key)
    )
  );
  return {
    since: stored.since,
    seen: Object.assign({}, stored.seen, ...extraParts),
    ...(isNil(stored.resume) ? {} : { resume: stored.resume }),
  };
}

async function save({
  store,
  checkpoint,
}: {
  store: Store;
  checkpoint: NotionCheckpoint;
}): Promise<void> {
  const { seen, ...rest } = compact(checkpoint);
  const entries = Object.entries(seen);
  const parts = Array.from(
    { length: Math.max(1, Math.ceil(entries.length / SEEN_PART_SIZE)) },
    (_, index) =>
      Object.fromEntries(
        entries.slice(index * SEEN_PART_SIZE, (index + 1) * SEEN_PART_SIZE)
      )
  );
  const extraSeen =
    parts.length > 1
      ? { id: randomUUID(), count: parts.length - 1 }
      : undefined;
  const previous = await store.get<StoredCheckpoint>(CHECKPOINT_KEY);
  const keys = extraPartKeys(extraSeen);
  const written = await tryCatch(async () => {
    await Promise.all(
      keys.map((key, index) => store.put(key, parts[index + 1]))
    );
    await store.put(CHECKPOINT_KEY, {
      ...rest,
      seen: parts[0],
      ...(isNil(extraSeen) ? {} : { extraSeen }),
    });
  });
  if (written.error) {
    await Promise.allSettled(keys.map((key) => store.delete(key)));
    throw written.error;
  }
  await Promise.allSettled(
    extraPartKeys(previous?.extraSeen).map((key) => store.delete(key))
  );
}

async function enable({
  store,
  isRepublish,
  fetchLatest,
}: {
  store: Store;
  isRepublish: boolean | undefined;
  fetchLatest: () => Promise<CheckpointItem[]>;
}): Promise<void> {
  if (isRepublish) {
    const existing = await load({ store });
    if (!isNil(existing)) {
      return;
    }
    const legacy = fromLegacyLastItem(await store.get<unknown>(LEGACY_KEY));
    if (!isNil(legacy)) {
      await save({ store, checkpoint: legacy });
      await store.delete(LEGACY_KEY);
      return;
    }
  }
  await save({ store, checkpoint: initial(await fetchLatest()) });
}

function initial(items: CheckpointItem[]): NotionCheckpoint {
  if (items.length === 0) {
    return {
      since: dayjs().subtract(1, 'minute').startOf('minute').valueOf(),
      seen: {},
    };
  }
  const since = newestTime(items);
  return { since, seen: versionsAt({ items, time: since }) };
}

function advance({
  checkpoint,
  items,
}: {
  checkpoint: NotionCheckpoint;
  items: CheckpointItem[];
}): { fresh: CheckpointItem[]; checkpoint: NotionCheckpoint } {
  const fresh = items.filter(
    (item) =>
      item.time > checkpoint.since ||
      (item.time === checkpoint.since &&
        checkpoint.seen[item.id] !== item.version)
  );
  const since = Math.max(checkpoint.since, newestTime(items));
  const carried = since === checkpoint.since ? checkpoint.seen : {};
  return {
    fresh,
    checkpoint: {
      ...checkpoint,
      since,
      seen: { ...carried, ...versionsAt({ items, time: since }) },
    },
  };
}

function compact(checkpoint: NotionCheckpoint): NotionCheckpoint {
  if (!isNil(checkpoint.resume) || !isSettled(checkpoint.since)) {
    return checkpoint;
  }
  return {
    since: dayjs(checkpoint.since).add(1, 'minute').startOf('minute').valueOf(),
    seen: {},
  };
}

function isSettled(time: number): boolean {
  return (
    dayjs(time).add(SETTLE_AFTER_MINUTES, 'minute').valueOf() <= Date.now()
  );
}

function extraPartKeys(extraSeen: ExtraSeen | undefined): string[] {
  return Array.from(
    { length: extraSeen?.count ?? 0 },
    (_, index) => `${CHECKPOINT_KEY}_seen_${extraSeen?.id}_${index + 1}`
  );
}

function fingerprint(parts: string[]): string {
  return createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('hex')
    .slice(0, 16);
}

function versionsAt({
  items,
  time,
}: {
  items: CheckpointItem[];
  time: number;
}): Record<string, string> {
  return Object.fromEntries(
    items
      .filter((item) => item.time === time)
      .map((item) => [item.id, item.version])
  );
}

function newestTime(items: CheckpointItem[]): number {
  return items.reduce(
    (newest, item) => Math.max(newest, item.time),
    Number.NEGATIVE_INFINITY
  );
}

function fromLegacyLastItem(lastItem: unknown): NotionCheckpoint | null {
  if (typeof lastItem !== 'string') {
    return null;
  }
  const epoch = Number(lastItem.split('|')[1]);
  if (!Number.isFinite(epoch)) {
    return null;
  }
  return {
    since: dayjs(epoch).add(1, 'minute').startOf('minute').valueOf(),
    seen: {},
  };
}

const CHECKPOINT_KEY = 'notion_checkpoint';
const LEGACY_KEY = 'lastItem';
const SETTLE_AFTER_MINUTES = 3;
const SEEN_PART_SIZE = 5000;

export const notionCheckpoint = {
  load,
  save,
  enable,
  advance,
  fingerprint,
  isSettled,
};

export type NotionCheckpoint = {
  since: number;
  seen: Record<string, string>;
  resume?: { cursor: string; bound: number };
};

export type CheckpointItem = {
  id: string;
  version: string;
  time: number;
  data: unknown;
};

type StoredCheckpoint = NotionCheckpoint & { extraSeen?: ExtraSeen };

type ExtraSeen = { id: string; count: number };
