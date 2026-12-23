import {
  createAction,
  DynamicPropsValue,
  Property,
} from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionApi } from '../common/api';
import { notionClient } from '../common/client';
import { notionUtils } from '../common/utils';
import { getPageOrBlockChildrenActionOutputSchema } from '../output-schemas';

export const getPageOrBlockChildrenAction = createAction({
  auth: notionAuth,
  name: 'getPageOrBlockChildren',
  classification: 'READ',
  displayName: 'Get Block Content',
  description: "Read a page's content as blocks or as Markdown.",
  audience: 'human',
  aiMetadata: {
    description:
      'Reads the body content of a Notion page or block by recursively listing its child blocks, optionally rendered as markdown. Use when an agent needs to read what is actually written inside a page (text, nested blocks) rather than its metadata; requires the page or parent block id. Idempotent read-only fetch.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Page or block',
      icon: 'file',
      props: ['parentId'],
    },
    {
      key: 'output',
      display: 'section',
      label: 'Output',
      icon: 'sliders',
      props: ['markdown', 'dynamic'],
    },
  ],
  props: {
    parentId: Property.ShortText({
      displayName: 'Page or Block ID',
      description: 'Paste the ID, or map a page from a previous step.',
      required: true,
      placeholder: 'e.g. 1d4805e9774b8056820bc1083bff77e3',
    }),
    markdown: Property.Checkbox({
      displayName: 'Markdown',
      description: 'Return the content as Markdown instead of blocks.',
      required: false,
      defaultValue: false,
    }),
    dynamic: Property.DynamicProperties({
      auth: notionAuth,
      displayName: 'Dynamic Properties',
      refreshers: ['markdown'],
      required: true,
      props: async ({ markdown }) => {
        if (markdown) {
          return {};
        }
        const fields: DynamicPropsValue = {
          depth: Property.Number({
            displayName: 'Depth',
            description: 'How many levels of nested blocks to include.',
            required: true,
            defaultValue: 1,
          }),
        };
        return fields;
      },
    }),
  },
  outputSchema: getPageOrBlockChildrenActionOutputSchema,
  async run(context) {
    const client = notionClient.create({ auth: context.auth });

    if (context.propsValue.markdown) {
      return await notionApi.getPageMarkdown({
        client,
        pageId: context.propsValue.parentId,
      });
    } else {
      const blocks = await notionApi.listBlockChildren({
        client,
        blockId: context.propsValue.parentId,
        depth: context.propsValue.dynamic['depth'] ?? 1,
      });
      return notionUtils.withBlockText({ blocks });
    }
  },
});
