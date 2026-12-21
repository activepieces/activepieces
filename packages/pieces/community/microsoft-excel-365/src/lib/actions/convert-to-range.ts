import { createAction, MarkdownVariant, OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import { commonProps } from '../common/props';
import { getDrivePath, createMSGraphClient } from '../common/helpers';
import { excelAuth } from '../auth';

export const convertToRangeAction = createAction({
  auth: excelAuth,
  name: 'convert_to_range',
  classification: 'WRITE',
  description: 'Turn a table back into a normal range of cells.',
  audience: 'both',
  aiMetadata: { description: 'Convert an existing Excel table back into a plain cell range, removing table structure while keeping the data and formatting. Pick this as the inverse of Create Table when you no longer need table behavior. Not idempotent: re-running fails once the table no longer exists.', idempotent: false },
  displayName: 'Convert to Range',
  propertyGroups: [
    {
      key: 'workbook',
      display: 'section',
      label: 'Workbook',
      icon: 'file',
      props: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId', 'tableId', 'convert_info'],
    },
  ],
  props: {
    storageSource: commonProps.storageSource,
    siteId: commonProps.siteId,
    documentId: commonProps.documentId,
    workbookId: commonProps.workbookId,
    worksheetId: commonProps.worksheetId,
    tableId: commonProps.tableId,
    convert_info: Property.MarkDown({
      value: 'The table becomes plain cells. Its data and formatting stay.',
      variant: MarkdownVariant.INFO,
    }),
  },
  async run({ propsValue, auth }) {
    const { storageSource, siteId, documentId, workbookId, worksheetId, tableId } = propsValue;
    const cloud = (auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;

    if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
      throw new Error('please select SharePoint site and document library.');
    }
    const drivePath = getDrivePath(storageSource, siteId as string, documentId as string);

    const client = createMSGraphClient(auth['access_token'], cloud);
    const response = await client
      .api(`${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/tables/${tableId}/convertToRange`)
      .post({});

    return response;
  },
});
