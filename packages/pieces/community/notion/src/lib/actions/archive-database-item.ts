import { createAction } from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionProps } from '../common/props';
import { notionUtils } from '../common/utils';
import { archiveDatabaseItemActionOutputSchema } from '../output-schemas';

export const archiveDatabaseItemAction = createAction({
  auth: notionAuth,
  name: 'archive_database_item',
  classification: 'DESTRUCTIVE',
  displayName: 'Archive Database Item',
  description: 'Archive a database item. It can be restored later.',
  audience: 'human',
  aiMetadata: {
    description:
      'Soft-deletes a Notion database item by setting its archived flag, keeping it recoverable via Restore. Use when an agent must remove a record from active views without permanent deletion; requires the database_id and item id. Idempotent: archiving an already-archived item leaves it archived.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'item',
      display: 'section',
      label: 'Database item',
      icon: 'inbox',
      props: ['database_id', 'database_item_id'],
    },
  ],
  props: {
    database_id: notionProps.databaseId({ required: true }),
    database_item_id: notionProps.databaseItemId({ required: true }),
  },
  outputSchema: archiveDatabaseItemActionOutputSchema,
  async run(context) {
    const { database_id, database_item_id } = context.propsValue;

    if (!database_id) {
      throw new Error('Database selection is required');
    }

    if (!database_item_id) {
      throw new Error('Please select a database item to archive');
    }

    const client = notionClient.create({ auth: context.auth });

    try {
      const response = await client.pages.update({
        page_id: database_item_id,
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
          'Unable to archive item: Your Notion integration may lack edit permissions for this database. Please check your integration permissions in Notion.'
        );
      }

      if (message?.includes('not_found')) {
        throw new Error(
          'The selected item could not be found. It may have been deleted or moved to a different database.'
        );
      }

      throw new Error(`Failed to archive database item: ${message}`);
    }
  },
});
