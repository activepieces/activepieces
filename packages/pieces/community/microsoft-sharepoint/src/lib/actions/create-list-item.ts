import { microsoftSharePointAuth } from '../auth';
import { createAction } from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client } from '@microsoft/microsoft-graph-client';
import { microsoftSharepointCreateListItemOutputSchema } from '../output-schemas';

export const createListItemAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_create_list_item',
  outputSchema: microsoftSharepointCreateListItemOutputSchema,
  classification: 'WRITE',
  displayName: 'Create List Item',
  description: 'Creates a new item in a list.',
  audience: 'both',
  aiMetadata: {
    description: 'Adds a new item (row) to a SharePoint list on a given site, setting the list column field values you provide. Use to record a new entry in an existing list. Not idempotent: each call appends another item, so repeating it creates duplicates.',
    idempotent: false,
  },
  props: {
    siteId: microsoftSharePointCommon.siteId,
    listId: microsoftSharePointCommon.listId,
    listColumns: microsoftSharePointCommon.listColumns,
  },
  propertyGroups: [
    {
      key: 'item',
      display: 'section',
      label: 'Item',
      icon: 'file',
      props: ['siteId', 'listId', 'listColumns'],
    },
  ],
  async run(context) {
    const { siteId, listId, listColumns } = context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });
    const keptColumns = Object.fromEntries(
      Object.entries(listColumns).filter(
        ([, value]) => value !== undefined && value !== null && value !== ''
      )
    );
    const fieldWithArrayValues: Record<string, string> = {};

    Object.entries(keptColumns).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        fieldWithArrayValues[`${key}@odata.type`] = 'Collection(Edm.String)';
      }
    });
    const itemInput = {
      fields: { ...keptColumns, ...fieldWithArrayValues },
    };

    return await client
      .api(`/sites/${siteId}/lists/${listId}/items`)
      .post(itemInput);
  },
});
