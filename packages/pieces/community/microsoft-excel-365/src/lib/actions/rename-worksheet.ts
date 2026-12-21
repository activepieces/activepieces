import { createAction, MarkdownVariant, OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import { excelAuth } from '../auth';
import { commonProps } from '../common/props';
import { getDrivePath, createMSGraphClient } from '../common/helpers';

export const renameWorksheetAction = createAction({
  auth: excelAuth,
  name: 'rename_worksheet',
  classification: 'WRITE',
  displayName: 'Rename Worksheet',
  description: 'Change the name of an existing worksheet.',
  audience: 'both',
  aiMetadata: { description: 'Rename an existing worksheet (tab) within a workbook. Use to relabel a sheet without altering its contents. Effectively idempotent — applying the same target name leaves the sheet in the same state. The new name must be non-blank, 31 characters or fewer, avoid the characters / \\ ? * : [ ], and cannot be the reserved name "History".', idempotent: true },
  propertyGroups: [
    {
      key: 'workbook',
      display: 'section',
      label: 'Workbook',
      icon: 'file',
      props: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId'],
    },
    {
      key: 'new_name',
      display: 'section',
      label: 'New Name',
      icon: 'type',
      props: ['new_name', 'naming_rules'],
    },
  ],
  props: {
    storageSource: commonProps.storageSource,
    siteId: commonProps.siteId,
    documentId: commonProps.documentId,
    workbookId: commonProps.workbookId,
    worksheetId: commonProps.worksheetId,
    new_name: Property.ShortText({
      displayName: 'New Worksheet Name',
      placeholder: 'Q3 Sales',
      required: true
    }),
    naming_rules: Property.MarkDown({
      value: 'Names can be up to 31 characters, must be unique in the workbook, and cannot use `/ \\ ? * : [ ]` or the name History.',
      variant: MarkdownVariant.INFO,
    }),
  },
  async run(context) {
    const { storageSource, siteId, documentId, workbookId, worksheetId, new_name } = context.propsValue;
    const { access_token } = context.auth;
    const cloud = (context.auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;

    if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
      throw new Error('please select SharePoint site and document library.');
    }
    const drivePath = getDrivePath(storageSource, siteId as string, documentId as string);

    const client = createMSGraphClient(access_token, cloud);
    const response = await client
      .api(`${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}`)
      .patch({ name: new_name });

    return response;
  }
});
