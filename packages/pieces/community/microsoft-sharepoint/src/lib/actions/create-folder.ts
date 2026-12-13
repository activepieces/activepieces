import { microsoftSharePointAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client } from '@microsoft/microsoft-graph-client';
import { microsoftSharepointCreateFolderOutputSchema } from '../output-schemas';

export const createFolderAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_create_folder',
  outputSchema: microsoftSharepointCreateFolderOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Folder',
  description: 'Creates a folder at the path you choose.',
  audience: 'both',
  aiMetadata: {
    description: 'Creates a folder at a given path inside a SharePoint document library (drive), creating it relative to a parent folder path or the drive root. Use to provision a destination folder before uploading or moving files. Requires the target site and drive; the folder is keyed on its path, so re-running with the same path leaves the existing folder in place rather than producing a duplicate.',
    idempotent: true,
  },
  props: {
    siteId: microsoftSharePointCommon.siteId,
    driveId: microsoftSharePointCommon.driveId,
    parentFolder: Property.ShortText({
      displayName: 'Parent Folder',
      description: 'Path from the library root. Use / for the top level.',
      required: true,
      defaultValue: '/',
      width: 'half',
    }),
    folderName: Property.ShortText({
      displayName: 'Folder Name',
      description: 'Created inside the parent folder.',
      placeholder: 'Reports',
      required: true,
      width: 'half',
    }),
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
      key: 'folder',
      display: 'section',
      label: 'Folder',
      icon: 'file',
      props: ['parentFolder', 'folderName'],
    },
  ],
  async run(context) {
    const { driveId, parentFolder, folderName } = context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });

    const folderPath = buildFolderPath({ parentFolder, folderName });

    return await client.api(`/drives/${driveId}/root:${folderPath}`).patch({
      folder: {},
    });
  },
});

function buildFolderPath({
  parentFolder,
  folderName,
}: {
  parentFolder: string;
  folderName: string;
}): string {
  const withLeadingSlash = parentFolder.startsWith('/')
    ? parentFolder
    : `/${parentFolder}`;
  const withTrailingSlash = withLeadingSlash.endsWith('/')
    ? withLeadingSlash
    : `${withLeadingSlash}/`;
  return `${withTrailingSlash}${folderName}`;
}
