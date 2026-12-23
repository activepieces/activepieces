import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import { notionUtils } from '../../common/utils';
import { notionRestoreDatabaseItemActionOutputSchema } from '../../output-schemas';

export const restoreDatabaseItemAction = createAction({
  auth: notionAuth,
  name: 'notion_restore_database_item',
  classification: 'WRITE',
  displayName: 'Restore Database Item',
  description:
    'Restores an archived Notion database item back to active status by its page id.',
  audience: 'ai',
  aiMetadata: {
    description:
      "Un-archives a previously archived database row, returning it to active status. Use to recover a record archived via notion_archive_database_item; supply the archived row's page id. Safe to retry — restoring an already-active item is a no-op.",
    idempotent: true,
  },
  outputSchema: notionRestoreDatabaseItemActionOutputSchema,
  props: {
    item_id: Property.ShortText({
      displayName: 'Item ID',
      description:
        'The page id of the archived database row to restore. Resolve it via notion_query_database (with an archived filter) or from the response of notion_archive_database_item.',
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
        archived: false,
      });

      const { title, url } = notionUtils.describeItem({ response });

      return {
        success: true,
        message: `"${title}" has been successfully restored and is now active`,
        restoredItem: {
          id: response.id,
          title,
          url,
          restored_at: new Date().toISOString(),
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
          'Unable to restore item: Your Notion integration may lack edit permissions for this database. Please check your integration permissions in Notion and make sure the page is shared with the integration.'
        );
      }

      if (message?.includes('not_found')) {
        throw new Error(
          'The item could not be found. It may have been permanently deleted, or the page is not shared with the integration.'
        );
      }

      throw new Error(`Failed to restore database item: ${message}`);
    }
  },
});
