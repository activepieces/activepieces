import { createAction, Property } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { airtableAuth } from '../auth';
import { AirtableRecord } from '../common/models';
import { upsertRecordsActionOutputSchema } from '../output-schemas';

export const airtableUpsertRecordsAction = createAction({
  auth: airtableAuth,
  name: 'upsert_records',
  classification: 'WRITE',
  displayName: 'Upsert Records (Agent)',
  description: 'Create or update up to 10 records in one batch call.',
  audience: 'ai',
  outputSchema: upsertRecordsActionOutputSchema,
  aiMetadata: {
    description:
      'Batch upserts up to 10 records in one PATCH call. When Fields To Merge On is set, each record is matched on those field values and updated if found or created if not (keyed upsert). Without it, records that include an id are updated and the rest created. Idempotent: re-running with the same merge keys converges to the same state rather than duplicating.',
    idempotent: true,
  },
  props: {
    base_id: Property.ShortText({
      displayName: 'Base ID',
      description:
        'The Airtable base ID (e.g. "appXXXXXXXXXXXXXX"). Resolve it with List Bases (Agent).',
      required: true,
    }),
    table_id_or_name: Property.ShortText({
      displayName: 'Table ID or Name',
      description:
        'The table ID (e.g. "tblXXXXXXXXXXXXXX") or its exact name. Resolve it with Get Base Schema (Agent).',
      required: true,
    }),
    records: Property.Json({
      displayName: 'Records',
      description:
        'A JSON array of up to 10 records, each shaped {"fields": {"Name": "Acme", "Status": "Active"}}. To update an existing record without merge keys, include its id: {"id": "recXXXX", "fields": {...}}. Use Get Base Schema (Agent) for field names.',
      required: true,
    }),
    fields_to_merge_on: Property.Array({
      displayName: 'Fields To Merge On',
      description:
        'Optional list of field names used as the match key for upsert, e.g. ["Email"]. When set, records matching on these fields are updated, others created. Leave empty for a plain batch update by id.',
      required: false,
    }),
    typecast: Property.Checkbox({
      displayName: 'Typecast',
      description:
        'When true (default), Airtable coerces string values to the field type and auto-creates select options. Set false for strict typing.',
      required: false,
      defaultValue: true,
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;
    const { base_id, table_id_or_name, records, fields_to_merge_on, typecast } =
      propsValue;

    const recordList = records as unknown as {
      id?: string;
      fields: Record<string, unknown>;
    }[];

    if (!Array.isArray(recordList) || recordList.length === 0) {
      throw new Error('Records must be a non-empty JSON array.');
    }
    if (recordList.length > 10) {
      throw new Error(
        `Airtable accepts at most 10 records per upsert call; received ${recordList.length}. Split into batches of 10.`
      );
    }

    const mergeFields = (fields_to_merge_on as string[] | undefined) ?? [];

    try {
      const results = mergeFields.length > 0
        ? [await sendBatch({ token: auth.secret_text, baseId: base_id, table: table_id_or_name, method: HttpMethod.PATCH, records: recordList, typecast: typecast ?? true, mergeFields })]
        : [
          await sendBatch({ token: auth.secret_text, baseId: base_id, table: table_id_or_name, method: HttpMethod.PATCH, records: recordList.filter((record) => record.id), typecast: typecast ?? true, mergeFields: [] }),
          await sendBatch({ token: auth.secret_text, baseId: base_id, table: table_id_or_name, method: HttpMethod.POST, records: recordList.filter((record) => !record.id), typecast: typecast ?? true, mergeFields: [] }),
        ];
      const records = results.flatMap((result) => result.records);
      return {
        records,
        count: records.length,
        createdRecords: results.flatMap((result) => result.createdRecords),
        updatedRecords: results.flatMap((result) => result.updatedRecords),
      };
    } catch (error: any) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        throw new Error(
          'Airtable rejected the request (permission). Ensure the token has data.records.write scope and access to this base.'
        );
      }
      if (status === 404) {
        throw new Error(
          `Base "${base_id}" or table "${table_id_or_name}" was not found. Verify the IDs with List Bases (Agent) and Get Base Schema (Agent).`
        );
      }
      if (status === 422) {
        throw new Error(
          'Airtable rejected the upsert (422). Check the records array shape, that fieldsToMergeOn names exist, and the field values.'
        );
      }
      if (status === 429) {
        throw new Error('Airtable rate limit hit (429). Retry after a short delay.');
      }
      throw error;
    }
  },
});

async function sendBatch({ token, baseId, table, method, records, typecast, mergeFields }: {
  token: string;
  baseId: string;
  table: string;
  method: HttpMethod;
  records: { id?: string; fields: Record<string, unknown> }[];
  typecast: boolean;
  mergeFields: string[];
}): Promise<{ records: AirtableRecord[]; createdRecords: string[]; updatedRecords: string[] }> {
  if (records.length === 0) {
    return { records: [], createdRecords: [], updatedRecords: [] };
  }
  const response = await httpClient.sendRequest<{
    records: AirtableRecord[];
    createdRecords?: string[];
    updatedRecords?: string[];
  }>({
    method,
    url: `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(table)}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
    body: {
      records,
      typecast,
      ...(mergeFields.length > 0 ? { performUpsert: { fieldsToMergeOn: mergeFields } } : {}),
    },
  });
  const ids = response.body.records.map((record) => record.id);
  return {
    records: response.body.records,
    createdRecords: response.body.createdRecords ?? (method === HttpMethod.POST ? ids : []),
    updatedRecords: response.body.updatedRecords ?? (method === HttpMethod.PATCH && mergeFields.length === 0 ? ids : []),
  };
}
