import { Store } from '@activepieces/pieces-framework';
import { twentyApi } from './api';
import { twentyMetadataUtils } from './metadata';
import { twentyTimelineUtils } from './timeline';
import {
  TwentyAuthValue,
  TwentyDiffCache,
  TwentyObjectRef,
  TwentyRecord,
  TwentyTimelineDiff,
} from './types';

const SETTLE_DELAY_MS = 30 * 1000;
const DIFF_CACHE_KEY = 'twenty_timeline_diff_cache';
const CURSOR_KEY = 'twenty_timeline_cursor';

function settledUntil(): number {
  return Date.now() - SETTLE_DELAY_MS;
}

async function getCursor({
  store,
}: {
  store: Store;
}): Promise<number | undefined> {
  return (await store.get<number>(CURSOR_KEY)) ?? undefined;
}

async function reset({ store }: { store: Store }): Promise<void> {
  await store.delete(DIFF_CACHE_KEY);
  await store.delete(CURSOR_KEY);
}

async function findRecordsByDate({
  auth,
  object,
  dateField,
  since,
  until,
  limit,
}: {
  auth: TwentyAuthValue;
  object: TwentyObjectRef;
  dateField: 'createdAt' | 'deletedAt';
  since: number;
  until?: number;
  limit?: number;
}): Promise<TwentyRecord[]> {
  const after = `${dateField}[gt]:"${new Date(since).toISOString()}"`;
  return await twentyApi.listAllRecords({
    auth,
    objectNamePlural: object.namePlural,
    orderBy: `${dateField}[AscNullsLast]`,
    filter:
      until === undefined
        ? after
        : `${after},${dateField}[lte]:"${new Date(until).toISOString()}"`,
    limit,
  });
}

async function findUpdatedRecords({
  auth,
  object,
  trackedKeys,
  since,
  until,
  store,
}: {
  auth: TwentyAuthValue;
  object: TwentyObjectRef;
  trackedKeys: string[];
  since: number;
  until: number;
  store: Store;
}): Promise<UpdatedRecord[]> {
  const cache = (await store.get<TwentyDiffCache>(DIFF_CACHE_KEY)) ?? {};
  const timelines = await twentyApi.listTimelines({
    auth,
    targetColumn: twentyMetadataUtils.createTargetColumn({
      nameSingular: object.nameSingular,
    }),
    since,
    until,
  });
  await store.put(CURSOR_KEY, timelines.cursor);

  const activities =
    trackedKeys.length === 0
      ? timelines.activities
      : timelines.activities.flatMap((activity) => {
          const diff = Object.fromEntries(
            Object.entries(activity.diff).filter(([key]) =>
              trackedKeys.includes(key)
            )
          );

          return Object.keys(diff).length === 0 ? [] : [{ ...activity, diff }];
        });

  const changed = twentyTimelineUtils.findNewChanges({ activities, cache });
  await store.put(
    DIFF_CACHE_KEY,
    twentyTimelineUtils.nextDiffCache({ cache, changed, now: Date.now() })
  );
  const grouped = twentyTimelineUtils.groupChangesByRecord({ changed });

  const records = await twentyApi.getRecordsByIds({
    auth,
    objectNamePlural: object.namePlural,
    recordIds: [...grouped.keys()],
  });
  const recordsById = new Map(
    records.flatMap((record) =>
      typeof record.id === 'string' ? [[record.id, record]] : []
    )
  );
  return [...grouped].flatMap(([recordId, recordChanges]) => {
    const record = recordsById.get(recordId);
    return record === undefined ? [] : [{ record, ...recordChanges }];
  });
}

export const twentyRecordChanges = {
  settledUntil,
  getCursor,
  reset,
  findRecordsByDate,
  findUpdatedRecords,
};

export type UpdatedRecord = {
  record: TwentyRecord;
  changes: TwentyTimelineDiff;
  workspaceMemberIds: (string | null)[];
  updatedAt: string;
};
