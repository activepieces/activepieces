import { DriveItem } from '@microsoft/microsoft-graph-types';
import { microsoftSharePointAuth } from '../auth';
import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client, GraphError } from '@microsoft/microsoft-graph-client';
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
    searchFolderId: microsoftSharePointCommon.createFolderDropdown({
      displayName: 'Search In',
      description: 'Used with By Name. Leave empty to search the whole library.',
      required: false,
      includeRoot: false,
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
        
        const searchUrl = `/drives/${driveId}/root/search(q='${encodeURIComponent(searchQuery)}')`;

        try {
            const folderIds = searchFolderId && searchFolderId !== 'root'
                ? await listFolderAndSubfolderIds({ client, driveId, folderId: searchFolderId })
                : undefined;
            const response = await client.api(searchUrl).top(999).get();
            const files: DriveItem[] = response.value || [];
            return {
                success: true,
                files: folderIds
                    ? files.filter((file) => folderIds.has(file.parentReference?.id ?? ''))
                    : files,
            };
        } catch (error: any) {
            throw new Error(`Failed to search for file: ${error.message || 'Unknown error'}`);
        }
    }
  },
});

async function listFolderAndSubfolderIds({
  client,
  driveId,
  folderId,
}: {
  client: Client;
  driveId: string;
  folderId: string;
}): Promise<Set<string>> {
  const folderIds = new Set<string>([folderId]);
  const queue = [folderId];
  let requests = 0;
  while (queue.length > 0 && requests < MAX_FOLDER_REQUESTS) {
    const current = queue.shift();
    let next: string | undefined = `/drives/${driveId}/items/${current}/children?$select=id,folder&$top=999`;
    while (next && requests < MAX_FOLDER_REQUESTS) {
      const page: { value: DriveItem[]; '@odata.nextLink'?: string } = await client.api(next).get();
      requests++;
      for (const item of page.value) {
        if (item.folder && item.id) {
          folderIds.add(item.id);
          queue.push(item.id);
        }
      }
      next = page['@odata.nextLink'];
    }
  }
  return folderIds;
}

const MAX_FOLDER_REQUESTS = 50;
