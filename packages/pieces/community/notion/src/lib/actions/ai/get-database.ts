import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../../auth';
import { notionApi } from '../../common/api';
import { notionClient } from '../../common/client';
import { notionGetDatabaseActionOutputSchema } from '../../output-schemas';

export const getDatabaseAction = createAction({
  auth: notionAuth,
  name: 'notion_get_database',
  classification: 'READ',
  displayName: 'Get Database Schema',
  description:
    "Retrieves a Notion database's schema: its property names, field types, and select/status/relation options.",
  audience: 'ai',
  aiMetadata: {
    description:
      "Retrieves a Notion database's schema: its property names, field types, and select/status/relation options. Use to discover what fields exist and their valid values before creating, updating, or filtering rows. Resolve database_id via notion_search. Read-only and safe to retry.",
    idempotent: true,
  },
  outputSchema: notionGetDatabaseActionOutputSchema,
  props: {
    database_id: Property.ShortText({
      displayName: 'Database ID',
      description:
        'The id of the database to inspect. Resolve a database title into its id with notion_search (filter_type=database).',
      required: true,
    }),
  },
  async run(context) {
    const { database_id } = context.propsValue;

    if (!database_id) {
      throw new Error('Database ID is required');
    }

    const client = notionClient.create({ auth: context.auth });

    return await notionApi.getDatabaseStructure({
      client,
      databaseId: database_id,
    });
  },
});
