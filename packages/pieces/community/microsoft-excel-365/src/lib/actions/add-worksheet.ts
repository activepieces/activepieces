import { createAction, OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import { excelAuth } from '../auth';
import { commonProps } from '../common/props';
import { getDrivePath, createMSGraphClient } from '../common/helpers';

export const addWorksheetAction = createAction({
  auth: excelAuth,
  name: 'add_worksheet',
  classification: 'WRITE',
  description: 'Add a worksheet to a workbook',
  audience: 'both',
  aiMetadata: { description: 'Add a new worksheet (tab) to an existing workbook, optionally with a chosen name. Pick this to create a sheet before writing rows or tables into it. Not idempotent: each run adds another worksheet, and re-running can create duplicate or auto-named sheets.', idempotent: false },
  displayName: 'Add Worksheet',
  propertyGroups: [
    {
      key: 'workbook',
      display: 'section',
      label: 'Workbook',
      icon: 'file',
      props: ['storageSource', 'siteId', 'documentId', 'workbookId'],
    },
    {
      key: 'new_worksheet',
      display: 'section',
      label: 'New Worksheet',
      icon: 'file',
      props: ['worksheet_name'],
    },
  ],
  props: {
    storageSource: commonProps.storageSource,
    siteId: commonProps.siteId,
    documentId: commonProps.documentId,
    workbookId: commonProps.workbookId,
    worksheet_name: Property.ShortText({
      displayName: 'Worksheet Name',
      description: 'Must be unique in the workbook. Empty lets Excel pick a name.',
      placeholder: 'Sheet2',
      required: false,
    }),
  },
  async run({ propsValue, auth }) {
    const { storageSource, siteId, documentId, workbookId } = propsValue;
    const worksheet_name = propsValue['worksheet_name'];
    const cloud = (auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;

    if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
      throw new Error('please select SharePoint site and document library.');
    }
    const drivePath = getDrivePath(storageSource, siteId as string, documentId as string);

    const client = createMSGraphClient(auth['access_token'], cloud);

    const body = worksheet_name ? { name: worksheet_name } : {};

    const response = await client
      .api(`${drivePath}/items/${workbookId}/workbook/worksheets`)
      .post(body);

    return response;
  },
});
