import { createAction, Property } from '@activepieces/pieces-framework';

import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionUtils } from '../common/utils';
import { notionProps } from '../common/props';
import { appendToPageActionOutputSchema } from '../output-schemas';

export const appendToPageAction = createAction({
  auth: notionAuth,
  name: 'append_to_page',
  classification: 'WRITE',
  displayName: 'Append to Page',
  description: 'Appends content to the end of a page.',
  audience: 'human',
  aiMetadata: {
    description:
      'Appends new block content (parsed from markdown) to the end of an existing Notion page or block. Use when an agent must add to a page without altering existing content; requires the target page/block id. Not idempotent: each call appends again, duplicating the content on repeat.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'page',
      display: 'section',
      label: 'Page',
      icon: 'file',
      props: ['pageId'],
    },
    {
      key: 'content',
      display: 'section',
      label: 'Content',
      icon: 'text',
      props: ['content'],
    },
  ],
  props: {
    pageId: notionProps.pageId({ required: true }),
    content: Property.LongText({
      displayName: 'Content',
      description: 'Markdown is rendered into Notion blocks.',
      required: true,
    }),
  },
  outputSchema: appendToPageActionOutputSchema,
  async run(context) {
    const { pageId, content } = context.propsValue;

    const client = notionClient.create({ auth: context.auth });

    return await client.blocks.children.append({
      block_id: pageId,
      children: notionUtils.toMarkdownBlocks({ content }),
    });
  },
});
