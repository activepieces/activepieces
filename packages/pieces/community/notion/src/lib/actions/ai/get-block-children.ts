import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../../auth';
import { notionApi } from '../../common/api';
import { notionClient } from '../../common/client';
import { notionGetBlockChildrenActionOutputSchema } from '../../output-schemas';

export const getBlockChildrenAction = createAction({
  auth: notionAuth,
  name: 'notion_get_block_children',
  classification: 'READ',
  displayName: 'Get Page or Block Content',
  description:
    'Reads the body content of a page or block by recursively listing its child blocks, optionally rendered as markdown.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Reads the body content of a page or block by recursively listing its child blocks, optionally rendered as markdown. Use to read what is actually written inside a page (text, nested blocks) rather than its metadata. The block_id is a page id or parent-block id (from notion_search / notion_get_page). Read-only.',
    idempotent: true,
  },
  outputSchema: notionGetBlockChildrenActionOutputSchema,
  props: {
    block_id: Property.ShortText({
      displayName: 'Page or Block ID',
      description:
        'The id of the page or parent block whose content to read. Resolve via notion_search (page) or this action (child block ids).',
      required: true,
    }),
    markdown: Property.Checkbox({
      displayName: 'Markdown',
      description:
        'When enabled, return the content rendered as a markdown string. When disabled, return the raw Notion block JSON tree.',
      required: true,
      defaultValue: false,
    }),
    depth: Property.Number({
      displayName: 'Depth',
      description:
        'Recursively retrieve nested children up to this depth. Only used when Markdown is disabled. Defaults to 1.',
      required: false,
      defaultValue: 1,
    }),
  },
  async run(context) {
    const { block_id, markdown, depth } = context.propsValue;

    const client = notionClient.create({ auth: context.auth });

    if (markdown) {
      return await notionApi.getPageMarkdown({ client, pageId: block_id });
    }

    return await notionApi.listBlockChildren({
      client,
      blockId: block_id,
      depth: depth ?? 1,
    });
  },
});
