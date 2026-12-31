import { microsoftSharePointAuth } from '../auth';
import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client } from '@microsoft/microsoft-graph-client';
import { microsoftSharepointGetFolderContentsOutputSchema } from '../output-schemas';

export const getFolderContentsAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_get_folder_contents',
  outputSchema: microsoftSharepointGetFolderContentsOutputSchema,
  classification: 'SEARCH',
  displayName: 'Get Folder Contents',
  description: 'Lists the files and subfolders in a folder.',
  audience: 'both',
  aiMetadata: {
    description: 'Lists the immediate files and subfolders of a folder in a SharePoint document library (drive) on a given site, with optional paging, field selection, sorting, and inclusion of custom SharePoint column metadata. Use to enumerate or browse a folder one level deep. Read-only and idempotent; returns one page (default 200 items) with an @odata.nextLink for further pages.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'folder',
      display: 'section',
      label: 'Folder',
      icon: 'file',
      props: ['siteId', 'driveId', 'folderId'],
    },
  ],
  props: {
    siteId: microsoftSharePointCommon.siteId,
    driveId: microsoftSharePointCommon.driveId,
    folderId: microsoftSharePointCommon.createFolderDropdown({
      displayName: 'Folder',
      description: 'Pick "Root Folder" for the top level of the library.',
      required: true,
      includeRoot: true,
    }),
    includeCustomFields: Property.Checkbox({
        displayName: 'Include Column Values',
        description: "Adds each item's SharePoint column values. Slower.",
        required: false,
        advanced: true,
        defaultValue: false,
    }),
    top: Property.Number({
        displayName: 'Page Size',
        description: 'Most items to return. The API returns up to 200 by default.',
        required: false,
    }),
    select: Property.ShortText({
        displayName: 'Select Fields',
        description: 'Comma-separated properties to return.',
        placeholder: 'id,name,size,webUrl',
        required: false,
        advanced: true,
    }),
    orderby: Property.ShortText({
        displayName: 'Order By',
        description: 'Property and direction to sort by.',
        placeholder: 'name asc',
        required: false,
        advanced: true,
    }),
  },
  async run(context) {
    const { driveId, folderId, includeCustomFields, top, select, orderby } = context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });

    const baseUrl = folderId === 'root'
        ? `/drives/${driveId}/root/children`
        : `/drives/${driveId}/items/${folderId}/children`;


    const queryParams: {[key: string]: string | number} = {};
    if(includeCustomFields) {
        queryParams['$expand'] = 'listItem($expand=fields)';
    }
    if(top) {
        queryParams['$top'] = top;
    }
    if(select) {
        queryParams['$select'] = select;
    }
    if(orderby) {
        queryParams['$orderby'] = orderby;
    }

    const result = await client.api(baseUrl).query(queryParams).get();
    

    return result.value || [];
  },
});