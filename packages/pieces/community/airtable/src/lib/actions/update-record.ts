import {
  createAction,
  DynamicPropsValue,
} from '@activepieces/pieces-framework';

import { airtableCommon } from '../common';
import { airtableAuth } from '../auth';
import { updateRecordActionOutputSchema } from '../output-schemas';

export const airtableUpdateRecordAction = createAction({
  auth: airtableAuth,
  name: 'airtable_update_record',
  classification: 'WRITE',
  displayName: 'Update Airtable Record',
  description: 'Changes the fields you fill in on an existing record.',
  audience: 'human',
  outputSchema: updateRecordActionOutputSchema,
  aiMetadata: {
    description:
      'Updates an existing record identified by its record ID, writing only the supplied non-empty field values and leaving other fields untouched (PATCH semantics). Use when you already know the record ID and want to change specific fields. Idempotent: repeating with the same input yields the same final state.',
    idempotent: true,
  },
  props: {
    base: airtableCommon.base,
    tableId: airtableCommon.tableId,
    recordId: airtableCommon.recordId,
    fields: airtableCommon.updateFields,
  },
  async run(context) {
    const personalToken = context.auth;
    const { base: baseId, tableId, recordId, fields } = context.propsValue;

    const fieldsWithoutEmptyValues: DynamicPropsValue = {};

    Object.keys(fields).forEach((k) => {
      const value = fields[k];
      if (value === null || value === undefined || value === '') {
        return;
      }
      if (Array.isArray(value) && value.length === 0) {
        return;
      }
      fieldsWithoutEmptyValues[k] = value;
    });
    const updatedFields: Record<string, unknown> =
      await airtableCommon.createNewFields(
        personalToken.secret_text,
        baseId,
        tableId as string,
        fieldsWithoutEmptyValues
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
