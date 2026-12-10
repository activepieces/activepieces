import { createAction, OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import { excelAuth } from '../auth';
import { commonProps } from '../common/props';
import { getDrivePath, createMSGraphClient } from '../common/helpers';

export const createTableAction = createAction({
  auth: excelAuth,
  name: 'create_table',
  classification: 'WRITE',
  description: 'Create a table in a worksheet',
  audience: 'both',
  aiMetadata: { description: 'Create a structured Excel table from a cell range in a worksheet. Pick this to formalize raw cells into a named table so row/column actions can target it. Choose the range automatically from the worksheet used range or supply it manually in A1 notation, and indicate whether the first row holds column headers. Not idempotent: each run adds a new table.', idempotent: false },
  displayName: 'Create Table',
  propertyGroups: [
    {
      key: 'workbook',
      display: 'section',
      label: 'Workbook',
      icon: 'file',
      props: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId'],
    },
    {
      key: 'table_range',
      display: 'section',
      label: 'Table Range',
      icon: 'sliders',
      props: ['selectRange', 'range', 'hasHeaders'],
    },
  ],
  props: {
    storageSource: commonProps.storageSource,
    siteId: commonProps.siteId,
    documentId: commonProps.documentId,
    workbookId: commonProps.workbookId,
    worksheetId: commonProps.worksheetId,
    selectRange: Property.StaticDropdown({
      displayName: 'Range Source',
      required: true,
      defaultValue: 'auto',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          {
            label: 'Automatic',
            value: 'auto',
            icon: 'file',
          },
          {
            label: 'Manual',
            value: 'manual',
            icon: 'type',
          },
        ],
      },
    }),
    range: Property.ShortText({
      displayName: 'Range',
      description: 'Only used when Range Source is Manual.',
      required: false,
      defaultValue: 'A1:B2',
    }),
    hasHeaders: Property.Checkbox({
      displayName: 'First Row Contains Headers',
      required: true,
      defaultValue: true,
    }),
  },
  async run({ propsValue, auth }) {
    const { storageSource, siteId, documentId, workbookId, worksheetId } = propsValue;
    const selectRange = propsValue['selectRange'];
    const hasHeaders = propsValue['hasHeaders'];
    const cloud = (auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;

    if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
      throw new Error('please select SharePoint site and document library.');
    }
    const drivePath = getDrivePath(storageSource, siteId as string, documentId as string);

    const client = createMSGraphClient(auth['access_token'], cloud);

    let range: string | undefined;
    if (selectRange === 'auto') {
      const usedRangeResponse = await client
        .api(`${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/usedRange`)
        .select('address')
        .get();
      range = usedRangeResponse.address.split('!')[1];
    } else {
      range = propsValue['range'];
    }

    const result = await client
      .api(`${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/tables/add`)
      .post({ address: range, hasHeaders });

    return result;
  },
});
