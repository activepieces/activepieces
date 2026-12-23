import { createAction } from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionApi } from '../common/api';
import { notionClient } from '../common/client';
import { notionProps } from '../common/props';
import { retrieveDatabaseActionOutputSchema } from '../output-schemas';

export const retrieveDatabaseAction = createAction({
  auth: notionAuth,
  name: 'retrieve_database',
  classification: 'READ',
  displayName: 'Retrieve Database Structure',
  description: "Get a database's properties, field types and options.",
  audience: 'human',
  aiMetadata: {
    description:
      'Retrieves a Notion database schema: its properties, field types, and select/status/relation options. Use when an agent needs to discover what fields exist and their valid values before creating, updating, or filtering items in that database; requires the database_id. Idempotent read-only lookup.',
    idempotent: true,
  },
  props: {
    database_id: notionProps.databaseId({ required: true }),
  },
  outputSchema: retrieveDatabaseActionOutputSchema,
  async run(context) {
    const { database_id } = context.propsValue;

    if (!database_id) {
      throw new Error('Database ID is required');
    }

    const client = notionClient.create({ auth: context.auth });

    const structure = await notionApi.getDatabaseStructure({
      client,
      databaseId: database_id,
    });
    const { formStructure, summary } = structure;

    return {
      ...structure,
      message: `📊 Database structure retrieved successfully! Found ${
        summary.totalProperties
      } properties including ${
        Object.keys(formStructure.selectOptions).length
      } dropdown fields and ${
        Object.keys(formStructure.statusOptions).length
      } status fields.`,
    };
  },
});
