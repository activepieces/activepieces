import { Store, isNil } from '@activepieces/pieces-framework';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { dedupeById, isNonEmptyString, isRecord } from '.';

dayjs.extend(utc);

function toEpoch(value: unknown): number | null {
  if (!isNonEmptyString(value)) {
    return null;
  }
  const epoch = dayjs.utc(value).valueOf();
  return Number.isNaN(epoch) ? null : epoch;
}

function toDatedItems(items: Record<string, unknown>[]): DatedItem[] {
  const latest = Date.now() + CLOCK_TOLERANCE_MS;

  return dedupeById(items).flatMap((data) => {
    const epoch = toEpoch(data['created_at']);
    return epoch === null || epoch > latest
      ? []
      : [{ id: String(data['id'] ?? ''), epoch, data }];
  });
}

function newestFirst(
  items: Record<string, unknown>[]
): Record<string, unknown>[] {
  return [...items].sort(
    (a, b) => (toEpoch(b['created_at']) ?? 0) - (toEpoch(a['created_at']) ?? 0)
  );
}

function isNew({
  item,
  checkpoint,
}: {
  item: DatedItem;
  checkpoint: Checkpoint;
}): boolean {
  if (item.epoch !== checkpoint.epoch) {
    return item.epoch > checkpoint.epoch;
  }
  return checkpoint.ids !== null && !checkpoint.ids.includes(item.id);
}

function advance({
  checkpoint,
  items,
}: {
  checkpoint: Checkpoint;
  items: DatedItem[];
}): Checkpoint {
  return items.reduce<Checkpoint>((newest, item) => {
    if (item.epoch > newest.epoch) {
      return { epoch: item.epoch, ids: [item.id] };
    }
    return isNew({ item, checkpoint: newest })
      ? { epoch: newest.epoch, ids: [...(newest.ids ?? []), item.id] }
      : newest;
  }, checkpoint);
}

async function start({ store }: { store: Store }): Promise<Checkpoint> {
  const checkpoint = {
    epoch: Math.floor(Date.now() / 1000) * 1000,
    ids: [],
  };
  await save({ store, keys: LAST_POLL_KEYS, checkpoint });
  return checkpoint;
}

async function canContinue({ store }: { store: Store }): Promise<boolean> {
  return !isNil(await store.get<number>(LAST_POLL_KEYS.epoch));
}

async function read({
  store,
  keys,
}: {
  store: Store;
  keys: CheckpointKeys;
}): Promise<Checkpoint | null> {
  const epoch = await store.get<number>(keys.epoch);
  if (isNil(epoch)) {
    return null;
  }

  const saved = await store.get<unknown>(keys.ids);
  const ids =
    isRecord(saved) && saved['epoch'] === epoch && Array.isArray(saved['ids'])
      ? saved['ids'].map(String)
      : null;
  return { epoch, ids };
}

async function save({
  store,
  keys,
  checkpoint,
}: {
  store: Store;
  keys: CheckpointKeys;
  checkpoint: Checkpoint;
}): Promise<void> {
  await store.put(keys.epoch, checkpoint.epoch);
  if (checkpoint.ids === null) {
    await store.delete(keys.ids);
  } else {
    await store.put(keys.ids, checkpoint);
  }
}

async function clear({
  store,
  keys,
}: {
  store: Store;
  keys: CheckpointKeys;
}): Promise<void> {
  await store.delete(keys.epoch);
  await store.delete(keys.ids);
}

const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const LAST_POLL_KEYS: CheckpointKeys = {
  epoch: 'lastPoll',
  ids: 'lastPollIds',
};

export const pollCheckpoint = {
  LAST_POLL_KEYS,
  toDatedItems,
  newestFirst,
  isNew,
  advance,
  start,
  canContinue,
  read,
  save,
  clear,
};

export type DatedItem = {
  id: string;
  epoch: number;
  data: Record<string, unknown>;
};

export type Checkpoint = { epoch: number; ids: string[] | null };

export type CheckpointKeys = { epoch: string; ids: string };
