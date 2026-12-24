import {
  createTrigger,
  isNil,
  Store,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import {
  Client,
  collectPaginatedAPI,
  isFullBlock,
  isFullComment,
  iteratePaginatedAPI,
} from '@notionhq/client';
import type { CommentObjectResponse } from '@notionhq/client/build/src/api-endpoints';
import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionProps } from '../common/props';
import type { NotionAuthValue } from '../common/types';
import { notionUtils, type NotionCheckpoint } from '../common/utils';
import { newCommentTriggerOutputSchema } from '../output-schemas';

export const newCommentTrigger = createTrigger({
  auth: notionAuth,
  name: 'new_comment',
  classification: 'READ',
  displayName: 'New Comment',
  description:
    'Triggers when a comment is added to a page or to text inside it (the first 90 blocks of the page are checked).',
  aiMetadata: {
    description:
      'Fires when a new comment is posted on the selected Notion page or on text inside it (first 90 blocks), emitting the comment. Use to react to feedback or discussion activity on a specific page; requires read-comments capability on the integration.',
  },
  props: {
    page_id: notionProps.pageId({ required: true }),
  },
  outputSchema: newCommentTriggerOutputSchema,
  sampleData: {
    object: 'comment',
    id: '223805e9-774b-80b1-9194-001d0c8f56dd',
    parent: {
      type: 'page_id',
      page_id: '1d5805e9-774b-8071-80c0-ffcea9b13b94',
    },
    discussion_id: 'f1c805e9-774b-824f-8511-83edf6abbdda',
    created_time: '2025-07-01T07:19:00.000Z',
    last_edited_time: '2025-07-01T07:19:00.000Z',
    created_by: {
      object: 'user',
      id: '0f46d5cf-06ee-4350-8051-79ad10c898a6',
    },
    rich_text: [
      {
        type: 'text',
        text: {
          content: 'Good DX',
          link: null,
        },
        annotations: {
          bold: false,
          italic: false,
          strikethrough: false,
          underline: false,
          code: false,
          color: 'default',
        },
        plain_text: 'Good DX',
        href: null,
      },
    ],
    display_name: {
      type: 'integration',
      resolved_name: 'Activepieces',
    },
  },
  type: TriggerStrategy.POLLING,
  async test(ctx) {
    const comments = await listComments({
      auth: ctx.auth,
      pageId: ctx.propsValue.page_id ?? '',
    });
    return comments.slice(0, SAMPLE_SIZE).map((comment) => comment.data);
  },
  async onEnable(ctx) {
    if (ctx.isRepublish && !isNil(await loadCheckpoint({ store: ctx.store }))) {
      return;
    }
    const comments = await listComments({
      auth: ctx.auth,
      pageId: ctx.propsValue.page_id ?? '',
    });
    await ctx.store.put(
      CHECKPOINT_KEY,
      notionUtils.startCheckpoint({ items: comments })
    );
  },
  async onDisable() {
    return;
  },
  async run(ctx) {
    const comments = await listComments({
      auth: ctx.auth,
      pageId: ctx.propsValue.page_id ?? '',
    });
    const checkpoint = await loadCheckpoint({ store: ctx.store });
    if (isNil(checkpoint)) {
      await ctx.store.put(
        CHECKPOINT_KEY,
        notionUtils.startCheckpoint({ items: comments })
      );
      return [];
    }
    const { fresh, next } = notionUtils.advanceCheckpoint({
      checkpoint,
      items: comments,
    });
    await ctx.store.put(CHECKPOINT_KEY, next);
    return fresh.map((comment) => comment.data);
  },
});

async function loadCheckpoint({
  store,
}: {
  store: Store;
}): Promise<NotionCheckpoint | null> {
  const saved = await store.get<NotionCheckpoint>(CHECKPOINT_KEY);
  if (!isNil(saved)) {
    return saved;
  }
  const legacy = await store.get<string>(LEGACY_KEY);
  if (typeof legacy !== 'string' || !legacy.includes('|')) {
    return null;
  }
  return { since: Number(legacy.split('|')[1]) + 1, seen: [] };
}

async function listComments({
  auth,
  pageId,
}: {
  auth: NotionAuthValue;
  pageId: string;
}): Promise<CommentItem[]> {
  const client = notionClient.create({ auth });
  try {
    const blockIds = await listBlockIds({ client, pageId });
    const comments: CommentObjectResponse[] = [];
    for (const blockId of [pageId, ...blockIds]) {
      const page = await collectPaginatedAPI(client.comments.list, {
        block_id: blockId,
      });
      comments.push(...page.filter(isFullComment).reverse());
    }
    return comments
      .map((comment) => ({
        key: comment.id,
        time: Date.parse(comment.created_time),
        data: comment,
      }))
      .sort((a, b) => b.time - a.time);
  } catch (error) {
    if (notionClient.parseError({ error }).message?.includes('permissions')) {
      throw new Error('Integration lacks required "read comments" capability.');
    }
    throw error;
  }
}

async function listBlockIds({
  client,
  pageId,
}: {
  client: Client;
  pageId: string;
}): Promise<string[]> {
  const found: string[] = [];
  const parents = [pageId];
  while (parents.length > 0 && found.length < MAX_BLOCKS) {
    const parentId = parents.shift() ?? '';
    for await (const block of iteratePaginatedAPI(client.blocks.children.list, {
      block_id: parentId,
    })) {
      if (found.length >= MAX_BLOCKS) {
        break;
      }
      if (!isFullBlock(block) || SEPARATE_PAGE_TYPES.includes(block.type)) {
        continue;
      }
      found.push(block.id);
      if (block.has_children) {
        parents.push(block.id);
      }
    }
  }
  return found;
}

const CHECKPOINT_KEY = 'checkpoint';
const LEGACY_KEY = 'lastItem';
const SAMPLE_SIZE = 5;
const MAX_BLOCKS = 90;
const SEPARATE_PAGE_TYPES = ['child_page', 'child_database'];

type CommentItem = { key: string; time: number; data: CommentObjectResponse };
