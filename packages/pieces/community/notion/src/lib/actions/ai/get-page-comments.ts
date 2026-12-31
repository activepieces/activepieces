import { createAction, Property } from '@activepieces/pieces-framework';
import type { Client } from '@notionhq/client';
import { notionAuth } from '../../auth';
import { notionApi } from '../../common/api';
import { notionClient } from '../../common/client';
import { notionUtils } from '../../common/utils';
import { notionGetPageCommentsActionOutputSchema } from '../../output-schemas';

export const getPageCommentsAction = createAction({
  auth: notionAuth,
  name: 'notion_get_page_comments',
  classification: 'READ',
  displayName: 'Get Page Comments',
  description: 'Lists all comments on a page, grouped into discussion threads.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Lists all comments on a page, grouped into discussion threads. Use to read existing feedback or review discussions. Requires the "Read comments" capability and the page shared with the integration. Read-only.',
    idempotent: true,
  },
  outputSchema: notionGetPageCommentsActionOutputSchema,
  props: {
    page_id: Property.ShortText({
      displayName: 'Page ID',
      description:
        'The id of the page whose comments to list. Resolve via notion_search.',
      required: true,
    }),
  },
  async run(context) {
    const { page_id } = context.propsValue;

    if (!page_id) {
      throw new Error('Page ID is required');
    }

    const client = notionClient.create({ auth: context.auth });
    const allComments = await listComments({ client, pageId: page_id });
    const { pageComments, discussionThreads } = notionUtils.groupComments({
      comments: allComments,
    });
    return {
      totalComments: allComments.length,
      pageComments,
      discussionThreads,
      discussionCount: Object.keys(discussionThreads).length,
      allComments,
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
    const { message, code } = notionClient.parseError({ error });
    if (message?.includes('permissions') || code === 'unauthorized') {
      throw new Error(
        'Integration lacks required "Read comments" capability, or the page is not shared with it.'
      );
    }
    throw error;
  }
}
