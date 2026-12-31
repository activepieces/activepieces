import { createAction, Property } from '@activepieces/pieces-framework';

import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import { notionUtils } from '../../common/utils';
import { notionCreatePageActionOutputSchema } from '../../output-schemas';

export const createPageAction = createAction({
  auth: notionAuth,
  name: 'notion_create_page',
  classification: 'WRITE',
  displayName: 'Create Page',
  description:
    'Creates a new sub-page under an existing Notion page, with a title and optional markdown body.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Creates a new sub-page under an existing Notion page, with a title and optional markdown body. Use to add a free-form document page; to add a row to a database use notion_create_database_item instead. Resolve parent_page_id via notion_search. Each call creates a new page even with the same title.',
    idempotent: false,
  },
  outputSchema: notionCreatePageActionOutputSchema,
  props: {
    parent_page_id: Property.ShortText({
      displayName: 'Parent Page ID',
      description:
        'The id of the existing page to create the new page under. Resolve via notion_search.',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'The title of the new page.',
      required: false,
    }),
    content: Property.LongText({
      displayName: 'Content',
      description:
        'Optional body content for the page. Markdown is supported and converted to Notion blocks.',
      required: false,
    }),
  },
  async run(context) {
    const { parent_page_id, title, content } = context.propsValue;

    const client = notionClient.create({ auth: context.auth });

    const pageProperties = {
      title: {
        title: [
          {
            text: {
              content: title ?? '',
            },
          },
        ],
      },
    };

    const children = content ? notionUtils.toMarkdownBlocks({ content }) : [];

    try {
      return await client.pages.create({
        parent: {
          page_id: parent_page_id,
        },
        properties: pageProperties,
        children,
      });
    } catch (error) {
      const { message, code } = notionClient.parseError({ error });
      if (message?.includes('permissions') || code === 'unauthorized') {
        throw new Error(
          'Integration lacks required capabilities or the parent page is not shared with it. Ensure your Notion integration has "Insert content" capability enabled and the parent page is shared with it.'
        );
      }
      throw error;
    }
  },
});
