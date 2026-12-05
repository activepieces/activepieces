import { createAction, OAuth2PropertyValue, Property, tryCatch } from '@activepieces/pieces-framework';
import { GraphError } from '@microsoft/microsoft-graph-client';
import { excelAuth } from '../auth';
import { commonProps } from '../common/props';
import { getDrivePath, createMSGraphClient, normalizeRangeAddress } from '../common/helpers';

export const getRangeAction = createAction({
  auth: excelAuth,
  name: 'get_range',
  classification: 'READ',
  displayName: 'Get Cells in Range',
  description: 'Retrieve the cells in a range.',
  audience: 'both',
  aiMetadata: { description: 'Read a specific rectangular cell range from a worksheet using A1 notation (e.g. "A1:C10" or a single cell "B2"). Use when you know the exact addresses to fetch; for full-sheet or header-keyed reads use Get Worksheet Rows. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
    {
      key: 'workbook',
      display: 'section',
      label: 'Workbook',
      icon: 'file',
      props: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId']
    },
    {
      key: 'range',
      display: 'section',
      label: 'Range',
      icon: 'markdown',
      props: ['range']
    }
  ],
  props: {
    storageSource: commonProps.storageSource,
    siteId: commonProps.siteId,
    documentId: commonProps.documentId,
    workbookId: commonProps.workbookId,
    worksheetId: commonProps.worksheetId,
    range: Property.ShortText({
      displayName: 'Range',
      description: 'Cells in A1 notation, such as A1:C10, A:C or 2:5.',
      placeholder: 'A1:C10',
      required: true
    })
  },
  async run(context) {
    const { storageSource, siteId, documentId, workbookId, worksheetId, range } = context.propsValue;
    const { access_token } = context.auth;
    const cloud = (context.auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;

    if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
      throw new Error('please select SharePoint site and document library.');
    }
    const drivePath = getDrivePath(storageSource, siteId as string, documentId as string);

    const address = normalizeRangeAddress(range);
    const worksheetPath = `${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}`;
    const client = createMSGraphClient(access_token, cloud);

    if (!WHOLE_COLUMNS_OR_ROWS.test(address)) {
      return client.api(`${worksheetPath}/range(address='${address}')`).get();
    }

    const { data, error } = await tryCatch(() =>
      client.api(`${worksheetPath}/range(address='${address}')/usedRange(valuesOnly=true)`).get()
    );
    if (error instanceof GraphError && error.statusCode === 404) {
      const worksheet = await client.api(worksheetPath).get();
      return {
        address: `${worksheet.name}!${address}`,
        rowCount: 0,
        columnCount: 0,
        cellCount: 0,
        values: [],
        text: [],
        formulas: [],
        numberFormat: [],
        valueTypes: [],
      };
    }
    if (error) {
      throw error;
    }
    return data;
  }
});

const WHOLE_COLUMNS_OR_ROWS = /^(\$?[A-Z]+:\$?[A-Z]+|\$?[1-9]\d*:\$?[1-9]\d*)$/;
