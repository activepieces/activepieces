import { createAction, PieceAuth } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { tablesV2Records } from '../common/records';

export const downloadTable = createAction({
  audience: 'both',
  name: 'download_table',
  classification: 'READ',
  displayName: 'Download Table',
  description: 'Save every record of a table as a CSV file.',
  aiMetadata: {
    description:
      'Reads every record of an Activepieces Table and returns them as a CSV file with a header row of Field names. Use Find Records to read records as data, with filters. Read-only and idempotent.',
    idempotent: true,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
  },
  async run({ propsValue, server, files }) {
    const { tableExternalId } = propsValue;
    const [table, fields, records] = await Promise.all([
      tablesV2Client.getTable({ server, tableExternalId }),
      tablesV2Client.listFields({ server, tableExternalId }),
      tablesV2Client.listRecords({ server, tableExternalId, request: {}, limit: null }),
    ]);
    const name = `${table.name}.csv`;
    const file = await files.write({ fileName: name, data: Buffer.from(tablesV2Records.convertRecordsToCsv({ fields, records }), 'utf-8') });
    return { file, name, rowCount: records.length };
  },
});
