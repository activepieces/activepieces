import { microsoftSharePointAuth } from '../auth';
import {
  createAction,
  OAuth2PropertyValue,
  Property,
  DropdownOption,
  PiecePropValueSchema,
} from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client, PageCollection, GraphError } from '@microsoft/microsoft-graph-client';
import { DriveItem } from '@microsoft/microsoft-graph-types';
import { microsoftSharepointFindFileOutputSchema } from '../output-schemas';

export const findFileAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_find_file',
  outputSchema: microsoftSharepointFindFileOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find File',
  description: 'Look up a file by its name or path.',
  audience: 'both',
  aiMetadata: {
    description: 'Locates files in a SharePoint document library (drive) on a given site, either by exact path from the drive root or by keyword search on the file name (optionally scoped to a folder). Use to resolve a file ID/metadata before downloading, moving, or copying. Read-only and idempotent; path mode returns an empty result rather than erroring when the file is missing.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'location',
      display: 'section',
      label: 'Location',
      icon: 'location',
      props: ['siteId', 'driveId'],
    },
    {
      key: 'find',
      display: 'section',
      label: 'Find',
      icon: 'filter',
      props: ['findMethod', 'filePath', 'searchQuery', 'searchFolderId'],
    },
  ],
  props: {
    siteId: microsoftSharePointCommon.siteId,
    driveId: microsoftSharePointCommon.driveId,
    findMethod: Property.StaticDropdown({
        displayName: 'Find By',
        required: true,
        display: 'cards',
        options: {
            options: [
                { label: 'By Path', value: 'path', description: 'Exact path', icon: 'file' },
                { label: 'By Name', value: 'search', description: 'Search names', icon: 'filter' },
            ],
        },
        defaultValue: 'search',
    }),
    filePath: Property.ShortText({
        displayName: 'File Path',
        description: 'Used with By Path. The path from the library root.',
        placeholder: 'Documents/Reports/Q1-Report.docx',
        required: false,
    }),
    searchQuery: Property.ShortText({
        displayName: 'Search Query',
        description: 'Used with By Name. A file name or keyword.',
        placeholder: 'Q1-Report.docx',
        required: false,
    }),
    searchFolderId: Property.Dropdown({
      auth: microsoftSharePointAuth,
      displayName: 'Search In',
      description: 'Used with By Name. Leave empty to search the whole library.',
      required: false,
      refreshers: ['siteId', 'driveId'],
      options: async ({ auth, siteId, driveId }) => {
        if (!auth || !siteId || !driveId) {
          return {
            disabled: true,
            placeholder: 'Please select a site and library first.',
            options: [],
          };
        }
        const authValue = auth as PiecePropValueSchema<
          typeof microsoftSharePointAuth
        >;
        const cloud = (authValue as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
        const client = Client.initWithMiddleware({
          authProvider: {
            getAccessToken: () => Promise.resolve(authValue.access_token),
          },
          baseUrl: getGraphBaseUrl(cloud),
        });
        const options: DropdownOption<string>[] = [];
        let response: PageCollection = await client
          .api(
            `/sites/${siteId}/drives/${driveId}/root/children?$filter=folder ne null&$select=id,name`
          )
          .get();

        while (response.value.length > 0) {
          for (const item of response.value as DriveItem[]) {
            options.push({ label: item.name!, value: item.id! });
          }
          if (response['@odata.nextLink']) {
            response = await client.api(response['@odata.nextLink']).get();
          } else {
            break;
          }
        }
        return { disabled: false, options };
      },
    }),
  },
  async run(context) {
    const { driveId, findMethod, filePath, searchQuery, searchFolderId } = context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });

    if (findMethod === 'path') {
        if (!filePath) throw new Error("File Path is required when finding by path.");

        const cleanPath = filePath.startsWith('/') ? filePath.substring(1) : filePath;
        try {
            const result = await client.api(`/drives/${driveId}/root:/${encodeURI(cleanPath)}`).get();
            return {
                success: true,
                files: [result]
            };
        } catch(e) {
            const error = e as GraphError;
            if (error.statusCode === 404) {
                return {
                    success: true,
                    files: []
                };
            }
            throw new Error(`Failed to find file by path: ${error.message || 'Unknown error'}`);
        }
    } else { 
        if (!searchQuery) throw new Error("Search Query is required when searching by name.");
        
        let searchUrl = `/drives/${driveId}/`;
        if (searchFolderId) {
            searchUrl += `items/${searchFolderId}/`;
        } else {
            searchUrl += 'root/';
        }
        searchUrl += `search(q='${encodeURIComponent(searchQuery)}')`;

        try {
            const response = await client.api(searchUrl).get();
            return {
                success: true,
                files: response.value || []
            };
        } catch (error: any) {
            throw new Error(`Failed to search for file: ${error.message || 'Unknown error'}`);
        }
    }
  },
});