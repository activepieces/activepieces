import { microsoftSharePointAuth } from '../auth';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client } from '@microsoft/microsoft-graph-client';
import { microsoftSharepointUpdateListItemOutputSchema } from '../output-schemas';

export const updateListItemAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_update_list_item',
  outputSchema: microsoftSharepointUpdateListItemOutputSchema,
  classification: 'WRITE',
  displayName: 'Update List Item',
  description: 'Updates an existing item in a list.',
  audience: 'both',
  aiMetadata: {
    description: 'Updates the column field values of an existing item in a SharePoint list, identified by its list item ID on a given site. Use to edit a known row rather than create one. Requires a valid item ID; idempotent, since re-applying the same field values leaves the item in the same final state.',
    idempotent: true,
  },
  props: {
    siteId: microsoftSharePointCommon.siteId,
    listId: microsoftSharePointCommon.listId,
    listItemId: microsoftSharePointCommon.listItemId,
    changesInfo: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    listColumns: microsoftSharePointCommon.listColumnsForUpdate,
  },
  propertyGroups: [
    {
      key: 'item',
      display: 'section',
      label: 'Item',
      icon: 'file',
      props: ['siteId', 'listId', 'listItemId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['changesInfo', 'listColumns'],
    },
  ],
  async run(context) {
    const { siteId, listId, listItemId, listColumns } = context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });
    const keptColumns = Object.fromEntries(
      Object.entries(listColumns).filter(
        ([, value]) =>
          value !== undefined &&
          value !== null &&
          value !== '' &&
          !(Array.isArray(value) && value.length === 0)
      )
    );
    const fieldWithArrayValues: Record<string, string> = {};

    Object.entries(keptColumns).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        fieldWithArrayValues[`${key}@odata.type`] = 'Collection(Edm.String)';
      }
    });
    const itemInput = { ...keptColumns, ...fieldWithArrayValues };

    return await client
      .api(`/sites/${siteId}/lists/${listId}/items/${listItemId}/fields`)
      .patch(itemInput);
  },
});
