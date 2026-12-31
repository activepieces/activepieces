import { createAction, Property } from '@activepieces/pieces-framework';

import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionUtils } from '../common/utils';
import { notionProps } from '../common/props';
import { createPageActionOutputSchema } from '../output-schemas';

export const createPageAction = createAction({
  auth: notionAuth,
  name: 'createPage',
  classification: 'WRITE',
  displayName: 'Create Page',
  description:
    'Create a page inside another page, with a title and plain text.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates a new standalone page nested under an existing parent page, with a title and optional body content. Use when an agent must add free-form document pages (notes, docs) rather than database rows; requires the parent page id. Not idempotent: each call creates a new page even with identical title.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'parent',
      display: 'section',
      label: 'Parent page',
      icon: 'file',
      props: ['pageId'],
    },
    {
      key: 'new_page',
      display: 'section',
      label: 'New page',
      icon: 'text',
      props: ['title', 'content'],
    },
  ],
  props: {
    pageId: notionProps.pageId({
      required: true,
      displayName: 'Parent Page',
      description: 'The new page is created inside this page.',
    }),
    title: Property.ShortText({
      displayName: 'Title',
      placeholder: 'e.g. Meeting notes',
      required: false,
    }),
    content: Property.LongText({
      displayName: 'Content',
      description: 'Plain text body. Markdown is not rendered.',
      required: false,
    }),
  },
  outputSchema: createPageActionOutputSchema,

  async run(context) {
    const { pageId, title, content } = context.propsValue;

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

    const children = notionUtils.toParagraphBlocks({ content });

    return await client.pages.create({
      parent: {
        page_id: pageId,
      },
      properties: pageProperties,
      children,
    });
  },
});
