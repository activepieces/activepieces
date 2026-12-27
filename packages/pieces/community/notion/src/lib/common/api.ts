import { isNil } from '@activepieces/pieces-framework';
import { Client, collectPaginatedAPI, isFullBlock } from '@notionhq/client';
import type {
  CommentObjectResponse,
  QueryDatabaseResponse,
  SearchResponse,
} from '@notionhq/client/build/src/api-endpoints';
import { NotionToMarkdown } from 'notion-to-md';
import type {
  NotionBlockWithChildren,
  NotionDatabaseStructure,
  NotionRecord,
} from './types';
import { notionUtils } from './utils';

async function listPages({
  client,
  editedAfter,
}: {
  client: Client;
  editedAfter?: Date;
}): Promise<NotionRecord[]> {
  const isAfterCheckpoint = (page: object) =>
    isNil(editedAfter) ||
    ('last_edited_time' in page &&
      new Date(String(page.last_edited_time)).getTime() >
        editedAfter.getTime());

  const results: SearchResponse['results'] = [];
  let cursor: string | undefined;
  let readMore = true;
  while (readMore) {
    const response = await client.search({
      start_cursor: cursor,
      filter: { property: 'object', value: 'page' },
      sort: { direction: 'descending', timestamp: 'last_edited_time' },
    });
    const newer = response.results.filter(isAfterCheckpoint);
    results.push(...newer);
    cursor = response.next_cursor ?? undefined;
    readMore =
      !isNil(editedAfter) &&
      response.has_more &&
      newer.length === response.results.length;
  }
  return notionUtils.toRecords({ results });
}

async function readDatabaseItems({
  client,
  databaseId,
  timestamp,
  since,
  cursor,
  maxPages,
}: {
  client: Client;
  databaseId: string;
  timestamp: 'created_time' | 'last_edited_time';
  since: number;
  cursor: string | undefined;
  maxPages: number;
}): Promise<{ items: NotionRecord[]; cursor: string | undefined }> {
  const results: QueryDatabaseResponse['results'] = [];
  let nextCursor = cursor;
  for (let page = 0; page < maxPages; page++) {
    const onOrAfter = new Date(since).toISOString();
    const response: QueryDatabaseResponse = await client.databases.query({
      database_id: databaseId,
      start_cursor: nextCursor,
      page_size: 100,
      filter:
        timestamp === 'created_time'
          ? { timestamp, created_time: { on_or_after: onOrAfter } }
          : { timestamp, last_edited_time: { on_or_after: onOrAfter } },
      sorts: [{ timestamp, direction: 'ascending' }],
    });
    results.push(...response.results);
    nextCursor = response.has_more
      ? response.next_cursor ?? undefined
      : undefined;
    if (isNil(nextCursor)) {
      break;
    }
  }
  return { items: notionUtils.toRecords({ results }), cursor: nextCursor };
}

async function listNewestDatabaseItems({
  client,
  databaseId,
  timestamp,
}: {
  client: Client;
  databaseId: string;
  timestamp: 'created_time' | 'last_edited_time';
}): Promise<NotionRecord[]> {
  const response = await client.databases.query({
    database_id: databaseId,
    page_size: 100,
    sorts: [{ timestamp, direction: 'descending' }],
  });
  return notionUtils.toRecords({ results: response.results });
}

async function listPageComments({
  client,
  pageId,
}: {
  client: Client;
  pageId: string;
}): Promise<CommentObjectResponse[]> {
  const comments: CommentObjectResponse[] = [];
  let cursor: string | undefined;
  let hasMore = true;

  while (hasMore) {
    const response = await client.comments.list({
      block_id: pageId,
      start_cursor: cursor,
    });

    comments.push(...response.results);
    hasMore = response.has_more;
    cursor = response.next_cursor || undefined;
  }

  return comments;
}

async function listBlockChildren({
  client,
  blockId,
  depth,
  currentDepth = 0,
}: {
  client: Client;
  blockId: string;
  depth: number;
  currentDepth?: number;
}): Promise<NotionBlockWithChildren[]> {
  if (currentDepth >= depth) {
    return [];
  }

  const blocks: NotionBlockWithChildren[] = await collectPaginatedAPI(
    client.blocks.children.list,
    { block_id: blockId }
  );

  for (const block of blocks) {
    if (!isFullBlock(block) || !block.has_children) {
      continue;
    }
    const children = await listBlockChildren({
      client,
      blockId: block.id,
      depth,
      currentDepth: currentDepth + 1,
    });
    block.children = children;
  }

  return blocks;
}

async function getPageMarkdown({
  client,
  pageId,
}: {
  client: Client;
  pageId: string;
}): Promise<string> {
  const n2m = new NotionToMarkdown({
    notionClient: client,
    config: { parseChildPages: false },
  });
  return n2m.toMarkdownString(await n2m.pageToMarkdown(pageId)).parent;
}

async function getDatabaseStructure({
  client,
  databaseId,
}: {
  client: Client;
  databaseId: string;
}): Promise<NotionDatabaseStructure> {
  const database = await client.databases.retrieve({ database_id: databaseId });
  return notionUtils.describeDatabase({ database });
}

async function searchByTitle({
  client,
  query,
  objectType,
  exactMatch,
  limit,
}: {
  client: Client;
  query: string;
  objectType?: 'page' | 'database';
  exactMatch: boolean;
  limit: number;
}): Promise<NotionRecord[]> {
  const matches: NotionRecord[] = [];
  let cursor: string | undefined;
  do {
    const response = await client.search({
      query,
      ...(objectType
        ? { filter: { property: 'object', value: objectType } }
        : {}),
      sort: {
        direction: 'descending',
        timestamp: 'last_edited_time',
      },
      start_cursor: cursor,
      page_size: 100,
    });
    matches.push(
      ...notionUtils.toRecords({ results: response.results }).filter((item) =>
        notionUtils.titleMatches({
          title: notionUtils.getTitle(item),
          query,
          exactMatch,
        })
      )
    );
    cursor = response.has_more ? response.next_cursor ?? undefined : undefined;
  } while (cursor && matches.length < limit);
  return matches.slice(0, limit);
}

export const notionApi = {
  listPages,
  readDatabaseItems,
  listNewestDatabaseItems,
  listPageComments,
  listBlockChildren,
  getPageMarkdown,
  getDatabaseStructure,
  searchByTitle,
};
