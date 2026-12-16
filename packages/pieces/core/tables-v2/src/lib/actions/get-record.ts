import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, PieceAuth, TableV2Record } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { tablesV2Records } from '../common/records';
import { TablesV2Retry } from '../common/types';

export const getRecord = createAction({
  audience: 'both',
  name: 'get_record',
  classification: 'READ',
  displayName: 'Get Record',
  description: 'Get one record by its ID.',
  aiMetadata: {
    description:
      'Reads one record of an Activepieces Table by its record id. Use Find Records when the id is not known. Read-only and idempotent.',
    idempotent: true,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
    recordId: tablesV2Props.recordId,
  },
  async run({ propsValue, server }) {
    const { tableExternalId, recordId } = propsValue;
    const [fields, record] = await Promise.all([
      tablesV2Client.listFields({ server, tableExternalId }),
      tablesV2Client.send<TableV2Record>({
        server,
        method: HttpMethod.GET,
        path: `/${encodeURIComponent(tableExternalId)}/records/${encodeURIComponent(recordId)}`,
        retry: TablesV2Retry.READ,
      }),
    ]);
    return tablesV2Records.formatRecord({ record, fields });
  },
});
