import {
  createAction,
  Property,
  OAuth2PropertyValue
} from '@activepieces/pieces-framework';
import {
  httpClient,
  HttpMethod,
  AuthenticationType
} from '@activepieces/pieces-common';
import { excelAuth } from '../auth';
import { commonProps } from '../common/props';
import { getDrivePath, createMSGraphClient, numberToColumnName } from '../common/helpers';
import { getGraphBaseUrl } from '../common/microsoft-cloud';

export const findRowAction = createAction({
  auth: excelAuth,
  name: 'find_row',
  classification: 'SEARCH',
  displayName: 'Find Row',
  description: 'Filter a table by a column you pick and return the matching rows.',
  audience: 'both',
  aiMetadata: { description: 'Search a table for rows where a chosen column matches a given value, returning the matching rows. Pick this to look up rows by content rather than position (use Get Row by ID when the index is known). Matches the whole cell value, ignoring case, and never changes the table or its filters. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
    {
      key: 'workbook',
      display: 'section',
      label: 'Workbook',
      icon: 'file',
      props: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId', 'tableId']
    },
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['lookup_column', 'lookup_value']
    }
  ],
  props: {
    storageSource: commonProps.storageSource,
    siteId: commonProps.siteId,
    documentId: commonProps.documentId,
    workbookId: commonProps.workbookId,
    worksheetId: commonProps.worksheetId,
    tableId: commonProps.tableId,
    lookup_column: Property.Dropdown({
      auth: excelAuth,
      displayName: 'Column',
      required: true,
      refreshers: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId', 'tableId'],
      options: async ({ auth, storageSource, siteId, documentId, workbookId, tableId }) => {
        if (!auth || !workbookId || !tableId) {
          return {
            disabled: true,
            options: [],
            placeholder: 'Choose a workbook and table first.'
          };
        }
        if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
          return {
            disabled: true,
            options: [],
            placeholder: 'Choose a SharePoint site and document library first.'
          };
        }
        const authProp = auth as OAuth2PropertyValue;
        const drivePath = getDrivePath(storageSource as string, siteId as string, documentId as string);
        const response = await httpClient.sendRequest<{
          value: { id: string; name: string }[];
        }>({
          method: HttpMethod.GET,
          url: `${getGraphBaseUrl(authProp.props?.['cloud'])}/v1.0${drivePath}/items/${workbookId}/workbook/tables/${tableId}/columns`,
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: authProp.access_token
          }
        });

        return {
          disabled: false,
          options: response.body.value.map((column) => ({
            label: column.name,
            value: column.id
          }))
        };
      }
    }),
    lookup_value: Property.ShortText({
      displayName: 'Value',
      description: 'Rows whose cell equals this are returned.',
      placeholder: 'jane@example.com',
      required: true
    })
  },
  async run(context) {
    const { storageSource, siteId, documentId, workbookId, tableId, lookup_column, lookup_value } =
      context.propsValue;
    const { access_token } = context.auth;
    const cloud = (context.auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
    const columnId = lookup_column;

    if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
      throw new Error('please select SharePoint site and document library.');
    }
    const drivePath = getDrivePath(storageSource, siteId as string, documentId as string);

    const client = createMSGraphClient(access_token, cloud);
    const tablePath = `${drivePath}/items/${workbookId}/workbook/tables/${tableId}`;

    const column: { index: number } = await client.api(`${tablePath}/columns/${columnId}`).get();
    const body: TableBody = await client.api(`${tablePath}/dataBodyRange`).get();
    const needle = String(lookup_value).toLowerCase();

    return body.values.flatMap((row, i) => {
      const value = row[column.index];
      const text = body.text[i][column.index];
      if (String(value).toLowerCase() !== needle && String(text).toLowerCase() !== needle) {
        return [];
      }
      return [{
        index: i + 1,
        cellAddresses: [row.map((_, j) => `${numberToColumnName(body.columnIndex + j + 1)}${body.rowIndex + i + 1}`)],
        values: [row],
        text: [body.text[i]],
        formulas: [body.formulas[i]],
        numberFormat: [body.numberFormat[i]],
        valueTypes: [body.valueTypes[i]],
        rowCount: 1,
        columnCount: row.length,
      }];
    });
  }
});

type TableBody = {
  rowIndex: number;
  columnIndex: number;
  values: unknown[][];
  text: string[][];
  formulas: unknown[][];
  numberFormat: string[][];
  valueTypes: string[][];
};
