import { createHash } from 'node:crypto';
import { Client, isFullPage } from '@notionhq/client';
import { PageObjectResponse } from '@notionhq/client/build/src/api-endpoints';
import { isNil, Store, tryCatch } from '@activepieces/pieces-framework';
import { getNotionToken, NotionAuthValue } from '.';
import { enrichPage } from './enrich-page';

async function onEnable({ ctx, field }: PollParams): Promise<void> {
  if (ctx.isRepublish && !isNil(await ctx.store.get(CHECKPOINT_KEY))) {
    return;
  }
  await ctx.store.put(CHECKPOINT_KEY, await startCheckpoint({ ctx, field }));
}

async function onDisable({ ctx }: Pick<PollParams, 'ctx'>): Promise<void> {
  await ctx.store.delete(CHECKPOINT_KEY);
}

async function poll({ ctx, field }: PollParams): Promise<unknown[]> {
  const checkpoint = await ctx.store.get<Checkpoint>(CHECKPOINT_KEY);
  if (isNil(checkpoint)) {
    await onEnable({ ctx, field });
    return [];
  }
  const { rows, cursor } = await readRowsFrom({ ctx, field, checkpoint });
  const alreadySent = new Set(checkpoint.sent);
  const newRows = rows.filter(
    (row) => !alreadySent.has(fingerprint({ row, field }))
  );
  const newest = rows.reduce(
    (max, row) => (row[field] > max ? row[field] : max),
    checkpoint.newest
  );
  const sentAtNewest = [
    ...(newest === checkpoint.newest ? checkpoint.sent : []),
    ...rows
      .filter((row) => row[field] === newest)
      .map((row) => fingerprint({ row, field })),
  ];
  const next: Checkpoint = {
    since: isNil(cursor) ? newest : checkpoint.since,
    cursor,
    newest,
    sent: [...new Set(sentAtNewest)].slice(-MAX_SENT),
  };
  await ctx.store.put(CHECKPOINT_KEY, next);
  return newRows.map(enrichPage);
}

async function sample({ ctx, field }: PollParams): Promise<unknown[]> {
  const { rows } = await queryPage({
    ctx,
    field,
    direction: 'descending',
    pageSize: SAMPLE_SIZE,
  });
  return rows.map(enrichPage);
}

async function startCheckpoint({
  ctx,
  field,
}: PollParams): Promise<Checkpoint> {
  const { rows: newestRows } = await queryPage({
    ctx,
    field,
    direction: 'descending',
    pageSize: 1,
  });
  const since = newestRows[0]?.[field] ?? minuteAgo();
  const { rows } = await readRows({ ctx, field, since });
  return {
    since,
    newest: since,
    sent: rows
      .filter((row) => row[field] === since)
      .map((row) => fingerprint({ row, field }))
      .slice(-MAX_SENT),
  };
}

async function readRowsFrom({
  ctx,
  field,
  checkpoint,
}: PollParams & { checkpoint: Checkpoint }): Promise<RowsRead> {
  const resumed = await tryCatch(() =>
    readRows({ ctx, field, since: checkpoint.since, cursor: checkpoint.cursor })
  );
  if (resumed.error === null) {
    return resumed.data;
  }
  if (isNil(checkpoint.cursor)) {
    throw resumed.error;
  }
  return readRows({ ctx, field, since: checkpoint.since });
}

async function readRows({
  ctx,
  field,
  since,
  cursor,
}: PollParams & { since: string; cursor?: string }): Promise<RowsRead> {
  const rows: PageObjectResponse[] = [];
  let nextCursor = cursor;
  for (let page = 0; page < MAX_PAGES_PER_CHECK; page++) {
    const result = await queryPage({
      ctx,
      field,
      direction: 'ascending',
      since,
      cursor: nextCursor,
    });
    rows.push(...result.rows);
    nextCursor = result.nextCursor;
    if (isNil(nextCursor)) {
      break;
    }
  }
  return { rows, cursor: nextCursor };
}

async function queryPage({
  ctx,
  field,
  direction,
  since,
  cursor,
  pageSize = PAGE_SIZE,
}: PollParams & {
  direction: 'ascending' | 'descending';
  since?: string;
  cursor?: string;
  pageSize?: number;
}): Promise<{ rows: PageObjectResponse[]; nextCursor: string | undefined }> {
  const notion = new Client({
    auth: getNotionToken(ctx.auth),
    notionVersion: '2022-02-22',
  });
  const response = await notion.databases.query({
    database_id: ctx.propsValue.database_id ?? '',
    filter: isNil(since) ? undefined : sinceFilter({ field, since }),
    sorts: [{ timestamp: field, direction }],
    start_cursor: cursor,
    page_size: pageSize,
  });
  return {
    rows: response.results.filter(isFullPage),
    nextCursor: response.has_more
      ? response.next_cursor ?? undefined
      : undefined,
  };
}

function sinceFilter({
  field,
  since,
}: {
  field: TimestampField;
  since: string;
}):
  | { timestamp: 'created_time'; created_time: { on_or_after: string } }
  | {
      timestamp: 'last_edited_time';
      last_edited_time: { on_or_after: string };
    } {
  return field === 'created_time'
    ? { timestamp: 'created_time', created_time: { on_or_after: since } }
    : {
        timestamp: 'last_edited_time',
        last_edited_time: { on_or_after: since },
      };
}

function fingerprint({
  row,
  field,
}: {
  row: PageObjectResponse;
  field: TimestampField;
}): string {
  const identity =
    field === 'created_time'
      ? [row.id]
      : [row.id, row.last_edited_time, withoutFileLinks(row.properties)];
  return createHash('sha256')
    .update(JSON.stringify(identity))
    .digest('base64url')
    .slice(0, 16);
}

function withoutFileLinks(
  properties: PageObjectResponse['properties']
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(properties).map(([name, property]) => [
      name,
      property.type === 'files'
        ? property.files.map((file) => file.name)
        : property,
    ])
  );
}

function minuteAgo(): string {
  const now = new Date();
  now.setUTCSeconds(0, 0);
  return new Date(now.getTime() - 60_000).toISOString();
}

const CHECKPOINT_KEY = 'checkpoint';
const PAGE_SIZE = 100;
const MAX_PAGES_PER_CHECK = 10;
const MAX_SENT = 10_000;
const SAMPLE_SIZE = 5;

export const notionDatabasePolling = { onEnable, onDisable, poll, sample };

type TimestampField = 'created_time' | 'last_edited_time';

type Checkpoint = {
  since: string;
  cursor?: string;
  newest: string;
  sent: string[];
};

type RowsRead = { rows: PageObjectResponse[]; cursor: string | undefined };

type PollParams = {
  ctx: {
    auth: NotionAuthValue;
    store: Store;
    propsValue: { database_id?: string };
    isRepublish?: boolean;
  };
  field: TimestampField;
};
