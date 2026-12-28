import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';

import { airtableCommon } from '../common';
import { airtableAuth } from '../auth';
import { cleanRecordActionOutputSchema } from '../output-schemas';

export const airtableCleanRecordAction = createAction({
  auth: airtableAuth,
  name: 'airtable_clean_record',
  classification: 'DESTRUCTIVE',
  displayName: 'Clean Record',
  description: 'Updates a record and empties every field you leave blank.',
  audience: 'both',
  outputSchema: cleanRecordActionOutputSchema,
  aiMetadata: {
    description:
      'Clears (empties) the specified fields on an existing record identified by its record ID, leaving unspecified fields untouched. Use to blank out field values rather than set them. Idempotent: re-running with the same input leaves the same cleared state.',
    idempotent: true,
  },
  props: {
    base: airtableCommon.base,
    tableId: airtableCommon.tableId,
    recordId: airtableCommon.recordId,
    fields: airtableCommon.fields,
    fields_to_clear: Property.Array({
      displayName: 'Fields to Clear',
      description: 'Field names or IDs to empty, on top of the fields left blank above. Use it to clear a Number or Date field from an agent.',
      required: false,
    }),
  },
  async run(context) {
    const personalToken = context.auth;
    const { base: baseId, tableId, recordId, fields, fields_to_clear } = context.propsValue;

    const clearedFields = await resolveFieldsToClear({
      token: personalToken.secret_text,
      baseId,
      tableId: tableId as string,
      namesOrIds: (fields_to_clear ?? []).map(String),
    });
    const updatedFields: Record<string, unknown> =
      await airtableCommon.createNewFields(
        personalToken.secret_text,
        baseId,
        tableId as string,
        { ...fields, ...clearedFields },
        true
      );

    return await airtableCommon.updateRecord({
      personalToken: personalToken.secret_text,
      baseId: baseId as string,
      tableId: tableId as string,
      recordId: recordId as string,
      fields: updatedFields as Record<string, unknown>,
      typecast: true,
    });
  },
});

async function resolveFieldsToClear({ token, baseId, tableId, namesOrIds }: {
  token: string;
  baseId: string;
  tableId: string;
  namesOrIds: string[];
}): Promise<Record<string, null>> {
  if (namesOrIds.length === 0) {
    return {};
  }
  const table = await airtableCommon.fetchTable({ token, baseId, tableId });
  return Object.fromEntries(namesOrIds.map((nameOrId) => {
    const field = table.fields.find((candidate) => candidate.id === nameOrId || candidate.name === nameOrId);
    if (!field) {
      throw new Error(`Fields to Clear: "${nameOrId}" is not a field in table "${table.name}".`);
    }
    return [field.id, null];
  }));
}
