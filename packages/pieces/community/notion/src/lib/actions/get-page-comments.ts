import { createAction } from '@activepieces/pieces-framework';
import type { Client } from '@notionhq/client';
import { notionAuth } from '../auth';
import { notionApi } from '../common/api';
import { notionClient } from '../common/client';
import { notionUtils } from '../common/utils';
import { notionProps } from '../common/props';
import { getPageCommentsActionOutputSchema } from '../output-schemas';

export const getPageCommentsAction = createAction({
  auth: notionAuth,
  name: 'get_page_comments',
  classification: 'READ',
  displayName: 'Get Page Comments',
  description: 'Get all comments on a page, grouped by thread.',
  audience: 'human',
  aiMetadata: {
    description:
      'Lists all comments on a Notion page, grouped into discussion threads. Use when an agent must read existing feedback or review discussions on a page; requires the page id and the integration must have read-comments capability. Idempotent read-only lookup.',
    idempotent: true,
  },
  props: {
    page_id: notionProps.pageId({ required: true }),
  },
  outputSchema: getPageCommentsActionOutputSchema,
  async run(context) {
    const { page_id } = context.propsValue;

    if (!page_id) {
      throw new Error('Page ID is required');
    }

    const client = notionClient.create({ auth: context.auth });
    const comments = await listComments({ client, pageId: page_id });
    const allComments = comments.map((comment) => ({
      ...comment,
      plain_text: notionUtils.richTextToPlain(comment.rich_text),
    }));
    const { pageComments, discussionThreads } = notionUtils.groupComments({
      comments: allComments,
    });
    const threadCount = Object.keys(discussionThreads).length;

    return {
      success: true,
      totalComments: allComments.length,
      pageComments,
      discussionThreads,
      discussionCount: threadCount,
      allComments,
      summary: {
        totalComments: allComments.length,
        discussionThreads: threadCount,
        standaloneComments: pageComments.length,
      },
      message:
        allComments.length === 0
          ? `📝 No comments found on this page yet.`
          : `💬 Successfully retrieved ${allComments.length} comment${
              allComments.length === 1 ? '' : 's'
            } from page${
              threadCount > 0
                ? ` organized into ${threadCount} discussion thread${
                    threadCount === 1 ? '' : 's'
                  }`
                : ''
            }.`,
    };
  },
});

async function listComments({
  client,
  pageId,
}: {
  client: Client;
  pageId: string;
}) {
  try {
    return await notionApi.listPageComments({ client, pageId });
  } catch (error) {
    const { message } = notionClient.parseError({ error });
    if (message?.includes('permissions')) {
      throw new Error('Integration lacks required "read comments" capability.');
    }
    throw error;
  }
}
