import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import { notionUpdateBlockActionOutputSchema } from '../../output-schemas';

const RICH_TEXT_LIMIT = 2000;

const TEXT_BLOCK_TYPES = [
  'paragraph',
  'heading_1',
  'heading_2',
  'heading_3',
  'bulleted_list_item',
  'numbered_list_item',
  'to_do',
  'quote',
  'callout',
  'code',
] as const;

type TextBlockType = (typeof TEXT_BLOCK_TYPES)[number];

function toRichText(content: string): Array<{ text: { content: string } }> {
  const chunks: Array<{ text: { content: string } }> = [];
  for (let i = 0; i < content.length; i += RICH_TEXT_LIMIT) {
    chunks.push({ text: { content: content.slice(i, i + RICH_TEXT_LIMIT) } });
  }
  return chunks.length > 0 ? chunks : [{ text: { content: '' } }];
}

function isLegacyBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function resolveChecked(value: unknown): boolean | undefined {
  if (isLegacyBoolean(value)) {
    return value;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'yes' || normalized === 'true') {
    return true;
  }
  if (normalized === 'no' || normalized === 'false') {
    return false;
  }
  return undefined;
}

export const updateBlockAction = createAction({
  auth: notionAuth,
  name: 'notion_update_block',
  classification: 'WRITE',
  displayName: 'Update Block Text',
  description: 'Replaces the text content of a single existing block by id.',
  audience: 'ai',
  aiMetadata: {
    description:
      "Replaces the text content of a single existing block by id (resolve via notion_get_block_children). Use to edit one block's text in place; to add new blocks use notion_append_to_page. Safe to retry — re-applying the same content converges. The block_type must match the actual block's type; text is split at Notion's 2000-char-per-object cap. For to_do blocks set checked to yes/no only to change the state; omit it (or 'unchanged') to keep the current state. For code blocks set language only to change it; omit it to keep the current language.",
    idempotent: true,
  },
  outputSchema: notionUpdateBlockActionOutputSchema,
  props: {
    block_id: Property.ShortText({
      displayName: 'Block ID',
      description:
        'The id of the block to update. Resolve via notion_get_block_children.',
      required: true,
    }),
    content: Property.LongText({
      displayName: 'Content',
      description:
        "The new plain-text content for the block. Split automatically at Notion's 2000-char-per-rich-text-object cap.",
      required: true,
    }),
    block_type: Property.StaticDropdown<TextBlockType>({
      displayName: 'Block Type',
      description:
        "The type of the block being updated — must match the block's actual type (see its type in notion_get_block_children). Defaults to paragraph.",
      required: false,
      defaultValue: 'paragraph',
      options: {
        options: [
          { label: 'Paragraph', value: 'paragraph' },
          { label: 'Heading 1', value: 'heading_1' },
          { label: 'Heading 2', value: 'heading_2' },
          { label: 'Heading 3', value: 'heading_3' },
          { label: 'Bulleted List Item', value: 'bulleted_list_item' },
          { label: 'Numbered List Item', value: 'numbered_list_item' },
          { label: 'To-do', value: 'to_do' },
          { label: 'Quote', value: 'quote' },
          { label: 'Callout', value: 'callout' },
          { label: 'Code', value: 'code' },
        ],
      },
    }),
    checked: Property.StaticDropdown<string>({
      displayName: 'Checked',
      description:
        'To-do blocks only: tick, untick, or leave the checkbox unchanged.',
      required: false,
      defaultValue: 'unchanged',
      options: {
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
          { label: 'Leave unchanged', value: 'unchanged' },
        ],
      },
    }),
    language: Property.ShortText({
      displayName: 'Language',
      description:
        'For code blocks only: the programming language (e.g. javascript, python). Ignored for other block types.',
      required: false,
    }),
  },
  async run(context) {
    const { block_id, content, block_type, checked, language } =
      context.propsValue;

    if (!block_id) {
      throw new Error('Block ID is required');
    }

    const type = block_type ?? 'paragraph';

    const client = notionClient.create({ auth: context.auth });

    const checkedState = resolveChecked(checked);
    const body: Record<string, unknown> = {
      rich_text: toRichText(content),
      ...(type === 'to_do' && checkedState !== undefined
        ? { checked: checkedState }
        : {}),
      ...(type === 'code' && language ? { language } : {}),
    };

    const update = { block_id, [type]: body };

    try {
      return await client.blocks.update(update);
    } catch (error) {
      const { message, code } = notionClient.parseError({ error });
      if (message?.includes('permissions') || code === 'unauthorized') {
        throw new Error(
          'Integration lacks required capabilities or the block is not shared with it. Ensure your Notion integration has "Update content" capability and the parent page is shared with it.'
        );
      }
      if (code === 'object_not_found') {
        throw new Error(
          'Block not found. It may have been deleted or is not shared with the integration.'
        );
      }
      if (code === 'validation_error') {
        throw new Error(
          `Notion rejected the update: ${message}. Confirm the Block Type matches the block's actual type (see notion_get_block_children).`
        );
      }
      throw error;
    }
  },
});
