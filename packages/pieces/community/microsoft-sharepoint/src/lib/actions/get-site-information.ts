import { microsoftSharePointAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client } from '@microsoft/microsoft-graph-client';
import { microsoftSharepointGetRootSiteOutputSchema } from '../output-schemas';

export const getSiteInformationAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_get_site_information',
  outputSchema: microsoftSharepointGetRootSiteOutputSchema,
  classification: 'READ',
  displayName: 'Get Site Information',
  description: "Gets a site's ID, title, web address and description.",
  audience: 'both',
  aiMetadata: {
    description: 'Fetches metadata for a single SharePoint site by its site ID (title, URL, description, and similar properties), with optional field selection. Use to inspect or confirm site details once you have its ID. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    siteId: microsoftSharePointCommon.siteId,
    select: Property.ShortText({
        displayName: 'Select Fields',
        description: 'Comma-separated properties. Empty returns the defaults.',
        placeholder: 'id,displayName,webUrl',
        required: false,
        advanced: true,
    }),
  },
  async run(context) {
    const { siteId, select } = context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });

    const request = client.api(`/sites/${siteId}`);
    
    if (select) {
        request.select(select.split(',').map(s => s.trim()));
    }

    return await request.get();
  },
});