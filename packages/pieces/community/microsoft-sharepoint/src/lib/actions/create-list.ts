import { microsoftSharePointAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client } from '@microsoft/microsoft-graph-client';
import { List } from '@microsoft/microsoft-graph-types';
import { microsoftSharepointCreateListOutputSchema } from '../output-schemas';

export const createListAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_create_list',
  outputSchema: microsoftSharepointCreateListOutputSchema,
  classification: 'WRITE',
  displayName: 'Create List',
  description: 'Creates a new list.',
  audience: 'both',
  aiMetadata: {
    description: 'Creates a new SharePoint list (with a display name and description) on a given site. Use when an agent needs a fresh list to hold structured items. Not idempotent: each call creates another list even if one with the same name already exists.',
    idempotent: false,
  },
  props: {
    siteId: microsoftSharePointCommon.siteId,
    displayName: Property.ShortText({
      displayName: 'List Name',
      placeholder: 'Projects',
      required: true,
    }),
    description: Property.ShortText({
      displayName: 'List Description',
      required: true,
    }),
  },
  async run(context) {
    const { siteId, displayName, description } = context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });

    const listInput: List = {
      displayName,
      description,
    };

    return await client.api(`/sites/${siteId}/lists`).post(listInput);
  },
});
