import { microsoftSharePointAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { Client, PageCollection } from '@microsoft/microsoft-graph-client';
import { Site } from '@microsoft/microsoft-graph-types';
import { microsoftSharepointFindSiteOutputSchema } from '../output-schemas';

export const findSiteAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_find_site',
  outputSchema: microsoftSharepointFindSiteOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Site',
  description: 'Finds SharePoint sites whose name matches a keyword.',
  audience: 'both',
  aiMetadata: {
    description: 'Searches SharePoint sites across the tenant by a name keyword and returns matching sites with their IDs, names, and URLs. Use as the entry point to resolve a site ID needed by other SharePoint actions. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    searchTerm: Property.ShortText({
      displayName: 'Site Name',
      description: 'A name or keyword to search for.',
      placeholder: 'Marketing',
      required: true,
    }),
  },
  async run(context) {
    const { searchTerm } = context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });

    const sites: Pick<Site, 'id' | 'displayName' | 'name' | 'webUrl'>[] = [];

    let response: PageCollection = await client
      .api(`/sites?search=${encodeURIComponent(searchTerm)}&$select=displayName,id,name,webUrl`)
      .get();

    while (response.value.length > 0) {
      for (const site of response.value as Site[]) {
        sites.push({
          id: site.id,
          displayName: site.displayName,
          name: site.name,
          webUrl: site.webUrl,
        });
      }
      if (response['@odata.nextLink']) {
        response = await client.api(response['@odata.nextLink']).get();
      } else {
        break;
      }
    }

    return { sites };
  },
});
