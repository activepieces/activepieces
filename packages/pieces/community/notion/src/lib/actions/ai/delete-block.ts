import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import { notionDeleteBlockActionOutputSchema } from '../../output-schemas';

export const deleteBlockAction = createAction({
  auth: notionAuth,
  name: 'notion_delete_block',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Block',
  description:
    'Deletes (archives) a single block by id, removing it from its page.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Deletes (archives) a single block by id, removing it from its page (recoverable from Notion trash). Use to remove one block resolved via notion_get_block_children; to trash a whole page use notion_archive_page. A repeat call on an already-deleted block 404s.',
    idempotent: false,
  },
  outputSchema: notionDeleteBlockActionOutputSchema,
  props: {
    block_id: Property.ShortText({
      displayName: 'Block ID',
      description:
        'The id of the block to delete. Resolve via notion_get_block_children.',
      required: true,
    }),
  },
  async run(context) {
    const { block_id } = context.propsValue;

    if (!block_id) {
      throw new Error('Block ID is required');
    }

    const client = notionClient.create({ auth: context.auth });

    try {
      return await client.blocks.delete({ block_id: block_id });
    } catch (error) {
      const { message, code } = notionClient.parseError({ error });
      if (message?.includes('permissions') || code === 'unauthorized') {
        throw new Error(
          'Integration lacks required capabilities or the block is not shared with it. Ensure your Notion integration has "Update content" capability and the parent page is shared with it.'
        );
      }
      if (code === 'object_not_found') {
        throw new Error(
          'Block not found. It may already be deleted, or is not shared with the integration.'
        );
      }
      throw error;
    }
  },
});
