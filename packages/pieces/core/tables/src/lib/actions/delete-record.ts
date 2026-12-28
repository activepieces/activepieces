import { createAction, PieceAuth, Property } from '@activepieces/pieces-framework';
import { tablesCommon } from '../common';
import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { deleteRecordActionOutputSchema } from '../output-schemas';

export const deleteRecord = createAction({
  audience: 'both',
  name: 'tables-delete-record',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Record(s)',
  description: 'Delete record(s) from a table.',
  aiMetadata: { description: 'Deletes one or more rows from an Activepieces Table by record ID, accepting a list of IDs in a single call. Pick this to remove specific known rows; use Clear Table to empty a table wholesale, or Delete Table to drop the table along with its schema. Requires the table ID plus the record IDs, which come from Find Records or a table trigger payload, and cannot delete by filter or field value. Idempotent: when none of the IDs exist (for example they were already deleted) the step still succeeds and lists them under notFound instead of deleted; in a mixed batch the server does not report which IDs were missing, so all of them are listed under deleted.', idempotent: true },
  auth: PieceAuth.None(),
  propertyGroups: [
    {
      key: 'records',
      display: 'section',
      label: 'Records to delete',
      icon: 'tag',
      props: ['table_id', 'records_ids'],
    },
  ],
  props: {
    table_id: tablesCommon.table_id,
    records_ids:  Property.Array({
      displayName: 'Record IDs',
      required: true,
      description: 'Usually mapped from a Find Records step or a table trigger.'
    }),
  },
  outputSchema: deleteRecordActionOutputSchema,
  async run(context) {
    const { records_ids, table_id } = context.propsValue;
    const ids = (Array.isArray(records_ids) ? records_ids : [])
      .map((id) => (typeof id === 'string' ? id.trim() : typeof id === 'number' ? String(id) : ''))
      .filter((id, index, all) => id.length > 0 && all.indexOf(id) === index);
    if (ids.length === 0) {
      throw new Error('No record IDs provided. Map at least one record ID, for example from a Find Records step.');
    }
    const tableId = await tablesCommon.convertTableExternalIdToId(table_id, context);

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        await httpClient.sendRequest({
          method: HttpMethod.DELETE,
          url: `${context.server.apiUrl}v1/records/`,
          body: {
            tableId,
            ids,
          },
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: context.server.token,
          },
        });
        return { success: true, deleted: ids, notFound: [] };
      } catch (error) {
        const status = responseStatus(error);
        if (status === 404) {
          return attempt > 0 ? { success: true, deleted: ids, notFound: [] } : { success: true, deleted: [], notFound: ids };
        }
        const retriable = status === undefined || status >= 500;
        if (!retriable || attempt === MAX_RETRIES) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * (attempt + 1)));
      }
    }
    return { success: true, deleted: ids, notFound: [] };
  },
});

function responseStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = error.response;
    if (typeof response === 'object' && response !== null && 'status' in response && typeof response.status === 'number') {
      return response.status;
    }
  }
  return undefined;
}

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 500;
