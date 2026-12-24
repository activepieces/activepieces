import { createAction, Property } from '@activepieces/pieces-framework';
import type { Client } from '@notionhq/client';
import type { UpdatePageParameters } from '@notionhq/client/build/src/api-endpoints';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import { notionUtils } from '../../common/utils';
import { notionUpdateDatabaseItemActionOutputSchema } from '../../output-schemas';

export const updateDatabaseItemAction = createAction({
  auth: notionAuth,
  name: 'notion_update_database_item',
  classification: 'WRITE',
  displayName: 'Update Database Item',
  description:
    'Overwrites property values on an existing Notion database row, identified by its page id, from a raw Notion properties object.',
  audience: 'ai',
  aiMetadata: {
    description:
      "Overwrites property fields on an existing database row identified by its page id. Supply the changed values as a raw Notion properties object (only the properties you include are changed); list columns to empty in Columns to Clear; call notion_get_database to learn names/types. Resolve the row's page id via notion_query_database or notion_find_database_item. Safe to retry — re-applying the same values converges.",
    idempotent: true,
  },
  outputSchema: notionUpdateDatabaseItemActionOutputSchema,
  props: {
    item_id: Property.ShortText({
      displayName: 'Item ID',
      description:
        'The page id of the database row to update. Resolve it via notion_query_database or notion_find_database_item.',
      required: true,
    }),
    properties: Property.Json({
      displayName: 'Properties',
      description:
        'A Notion properties object with the values to set: a map of property name to a typed value object. Only the properties you include are changed; others are left untouched. Example: { "Status": { "status": { "name": "Done" } }, "Estimate": { "number": 5 } }. To empty a column, use Columns to Clear. Run notion_get_database first to confirm property names and types.',
      required: false,
    }),
    columns_to_clear: Property.Array({
      displayName: 'Columns to Clear',
      description:
        'Names of columns to empty, e.g. Due, Estimate. A status column goes back to its default option, a checkbox is unchecked and a verification goes back to unverified. Overrides any value given for the same column in Properties.',
      required: false,
    }),
  },
  async run(context) {
    const { item_id } = context.propsValue;
    const properties = notionUtils.isEmptyObject(context.propsValue.properties)
      ? undefined
      : context.propsValue.properties;
    const columnsToClear = notionUtils.toNameList({
      value: context.propsValue.columns_to_clear,
    });

    if (!item_id) {
      throw new Error('Item ID is required');
    }
    if (
      properties !== undefined &&
      properties !== null &&
      (typeof properties !== 'object' || Array.isArray(properties))
    ) {
      throw new Error(
        'Properties must be a Notion properties JSON object (a map of property name to a typed value object). Run notion_get_database to learn the schema.'
      );
    }
    if (
      (properties === undefined || properties === null) &&
      columnsToClear.length === 0
    ) {
      throw new Error(
        'Nothing to update: give non-empty Properties to set, or column names in Columns to Clear. A value set to null in Properties arrives empty, so list columns to empty in Columns to Clear.'
      );
    }

    const client = notionClient.create({ auth: context.auth });

    try {
      const clears =
        columnsToClear.length > 0
          ? await buildClears({ client, itemId: item_id, columnsToClear })
          : {};
      const response = await client.pages.update({
        page_id: item_id,
        properties: {
          ...(properties ?? {}),
          ...clears,
        } as UpdatePageParameters['properties'],
      });
      return {
        success: true,
        item: response,
      };
    } catch (error) {
      if (notionClient.isExpiredAuth({ error })) {
        throw new Error(notionClient.expiredAuthMessage);
      }
      const { message, code, status } = notionClient.parseError({ error });
      if (
        code === 'validation_error' ||
        message?.includes('validation_error') ||
        status === 400
      ) {
        throw new Error(
          `Notion rejected the update (validation error): ${message}. Check that property names and value shapes match the database schema — run notion_get_database to confirm.`
        );
      }
      if (notionClient.isForbidden({ error })) {
        throw new Error(
          'Unable to update item: the integration may lack "update content" capability, or the page is not shared with the integration.'
        );
      }
      if (message?.includes('not_found') || code === 'object_not_found') {
        throw new Error(
          'Item not found. Check the item_id, or share the page with the integration.'
        );
      }
      throw new Error(`Failed to update database item: ${message}`);
    }
  },
});

async function buildClears({
  client,
  itemId,
  columnsToClear,
}: {
  client: Client;
  itemId: string;
  columnsToClear: string[];
}): Promise<Record<string, Record<string, unknown>>> {
  const page = await client.pages.retrieve({ page_id: itemId });
  const columns = 'properties' in page ? page.properties : {};
  return Object.fromEntries(
    columnsToClear.map((requested) => {
      const name = notionUtils.resolveColumnName({
        name: requested,
        columns: Object.keys(columns),
      });
      const type = columns[name].type;
      const empty = emptyValueFor({ type });
      if (empty === undefined) {
        throw new Error(
          READ_ONLY_TYPES.includes(type)
            ? `The column "${name}" (${type}) is read-only in Notion and can't be cleared.`
            : `The column "${name}" (${type}) can't be cleared by this step.`
        );
      }
      return [name, { [type]: empty }];
    })
  );
}

function emptyValueFor({ type }: { type: string }): unknown {
  switch (type) {
    case 'date':
    case 'number':
    case 'select':
    case 'status':
    case 'url':
    case 'email':
    case 'phone_number':
    case 'place':
      return null;
    case 'verification':
      return { state: 'unverified' };
    case 'title':
    case 'rich_text':
    case 'people':
    case 'multi_select':
    case 'relation':
    case 'files':
      return [];
    case 'checkbox':
      return false;
    default:
      return undefined;
  }
}

const READ_ONLY_TYPES = [
  'formula',
  'rollup',
  'created_time',
  'created_by',
  'last_edited_time',
  'last_edited_by',
  'unique_id',
  'button',
];
