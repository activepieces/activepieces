import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import { notionUtils } from '../../common/utils';
import { notionArchiveDatabaseItemActionOutputSchema } from '../../output-schemas';

export const archiveDatabaseItemAction = createAction({
  auth: notionAuth,
  name: 'notion_archive_database_item',
  classification: 'DESTRUCTIVE',
  displayName: 'Archive Database Item',
  description:
    'Archives (soft-deletes) a Notion database item by its page id, keeping it recoverable.',
  audience: 'ai',
  aiMetadata: {
    description:
      "Soft-deletes a database row by setting its archived flag, keeping it recoverable via notion_restore_database_item. Use to remove a record from active views without permanent deletion; resolve the row's page id via notion_query_database or notion_find_database_item. Safe to retry — re-archiving an already-archived item is a no-op.",
    idempotent: true,
  },
  outputSchema: notionArchiveDatabaseItemActionOutputSchema,
  props: {
    item_id: Property.ShortText({
      displayName: 'Item ID',
      description:
        'The page id of the database row to archive. Resolve it via notion_query_database or notion_find_database_item.',
      required: true,
    }),
  },
  async run(context) {
    const { item_id } = context.propsValue;

    if (!item_id) {
      throw new Error('Item ID is required');
    }

    const client = notionClient.create({ auth: context.auth });

    try {
      const response = await client.pages.update({
        page_id: item_id,
        archived: true,
      });

      const { title, url } = notionUtils.describeItem({ response });

      return {
        success: true,
        message: `"${title}" has been archived successfully`,
        archivedItem: {
          id: response.id,
          title,
          url,
          archived_at: new Date().toISOString(),
        },
        fullResponse: response,
      };
    } catch (error) {
      const { message } = notionClient.parseError({ error });
      if (
        message?.includes('permissions') ||
        message?.includes('unauthorized')
      ) {
        throw new Error(
          'Unable to archive item: Your Notion integration may lack edit permissions for this database. Please check your integration permissions in Notion and make sure the page is shared with the integration.'
        );
      }

      if (message?.includes('not_found')) {
        throw new Error(
          'The item could not be found. It may have been deleted, or the page is not shared with the integration.'
        );
      }

      throw new Error(`Failed to archive database item: ${message}`);
    }
  },
});
