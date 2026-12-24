import { createAction } from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionProps } from '../common/props';
import { notionUtils } from '../common/utils';
import { restoreDatabaseItemActionOutputSchema } from '../output-schemas';

export const restoreDatabaseItemAction = createAction({
  auth: notionAuth,
  name: 'restore_database_item',
  classification: 'WRITE',
  displayName: 'Restore Database Item',
  description: 'Restore an archived database item.',
  audience: 'human',
  aiMetadata: {
    description:
      'Un-archives a previously archived Notion database item, returning it to active status. Use when an agent must recover a record that was archived; requires the database_id and the archived item id. Idempotent: restoring an already-active item leaves it active.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'item',
      display: 'section',
      label: 'Database item',
      icon: 'inbox',
      props: ['database_id', 'archived_item_id'],
    },
  ],
  props: {
    database_id: notionProps.databaseId({ required: true }),
    archived_item_id: notionProps.archivedDatabaseItemId({ required: true }),
  },
  outputSchema: restoreDatabaseItemActionOutputSchema,
  async run(context) {
    const { database_id, archived_item_id } = context.propsValue;

    if (!database_id) {
      throw new Error('Database selection is required');
    }

    if (!archived_item_id) {
      throw new Error('Enter the ID of the archived item to restore');
    }

    const client = notionClient.create({ auth: context.auth });

    try {
      const response = await client.pages.update({
        page_id: archived_item_id,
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
          'Unable to restore item: Your Notion integration may lack edit permissions for this database. Please check your integration permissions in Notion.'
        );
      }

      if (message?.includes('not_found')) {
        throw new Error(
          'The selected item could not be found. It may have been permanently deleted or moved to a different database.'
        );
      }

      throw new Error(`Failed to restore database item: ${message}`);
    }
  },
});
