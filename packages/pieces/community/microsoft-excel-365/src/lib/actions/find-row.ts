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
import { getDrivePath, createMSGraphClient, getStartCell, numberToColumnName } from '../common/helpers';
import { WorkbookRange } from '@microsoft/microsoft-graph-types';
import { getGraphBaseUrl } from '../common/microsoft-cloud';

export const findRowAction = createAction({
  auth: excelAuth,
  name: 'find_row',
  classification: 'SEARCH',
  displayName: 'Find Row',
  description: 'Filter a table by a column you pick and return the matching rows.',
  audience: 'both',
  aiMetadata: { description: 'Search a table for rows where a chosen column matches a given value, returning the matching rows. Pick this to look up rows by content rather than position (use Get Row by ID when the index is known). Matching ignores case and never changes the table or its filters; read-only and idempotent.', idempotent: true },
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

    const column: { index: number } = await client.api(`${tablePath}/columns/${columnId}`).select('index').get();
    const body: WorkbookRange = await client.api(`${tablePath}/dataBodyRange`).get();

    const values = (body.values ?? []) as unknown[][];
    const text = (body.text ?? []) as unknown[][];
    const target = String(lookup_value).toLowerCase();
    const start = getStartCell(body.address);

    return values.flatMap((row, i) => {
      const matches = [row[column.index], text[i]?.[column.index]].some(
        (cell) => String(cell ?? '').toLowerCase() === target,
      );
      return matches ? [toRowView({ body, rowIndex: i, start })] : [];
    });
  }
});

function toRowView({ body, rowIndex, start }: { body: WorkbookRange; rowIndex: number; start: { row: number; column: number } }) {
  const pick = (grid: unknown) => (Array.isArray(grid) ? [grid[rowIndex]] : undefined);
  const columnCount = body.columnCount ?? 0;
  return {
    index: rowIndex + 1,
    cellAddresses: [
      Array.from({ length: columnCount }, (_, j) => `${numberToColumnName(start.column + j + 1)}${start.row + rowIndex}`),
    ],
    columnCount,
    rowCount: 1,
    values: pick(body.values),
    text: pick(body.text),
    formulas: pick(body.formulas),
    formulasLocal: pick(body.formulasLocal),
    formulasR1C1: pick(body.formulasR1C1),
    numberFormat: pick(body.numberFormat),
    valueTypes: pick(body.valueTypes),
  };
}
