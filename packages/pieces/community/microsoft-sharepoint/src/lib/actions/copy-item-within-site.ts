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
import { Client, PageCollection, ResponseType } from '@microsoft/microsoft-graph-client';
import { DriveItem } from '@microsoft/microsoft-graph-types';
import { microsoftSharepointCopyItemOutputSchema } from '../output-schemas';

const polling_delay_ms = 2000; 
const polling_timeout_secs = 120; 

async function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const copyItemWithinSiteAction = createAction({
  auth: microsoftSharePointAuth,
  name: 'microsoft_sharepoint_copy_item_within_site',
  outputSchema: microsoftSharepointCopyItemOutputSchema,
  classification: 'WRITE',
  displayName: 'Copy File or Folder Within Site',
  description: 'Copy a file or folder to another folder within the same site.',
  audience: 'both',
  aiMetadata: {
    description: 'Copies a file or folder to another folder within the same SharePoint site and drive, optionally renaming the copy; select the root to copy to the drive top level. Use for same-site duplication; for cross-site copies use the across-sites variant. The conflict behavior (fail, replace, or rename) controls name clashes. Not idempotent: each run produces another copy (rename mode) or overwrites the target (replace mode).',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Source',
      icon: 'file',
      props: ['siteId', 'driveId', 'itemId'],
    },
    {
      key: 'destination',
      display: 'section',
      label: 'Destination',
      icon: 'send',
      props: ['destinationFolderId'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Options',
      icon: 'sliders',
      props: ['newName', 'conflictBehavior'],
    },
  ],
  props: {
    siteId: microsoftSharePointCommon.siteId,
    driveId: microsoftSharePointCommon.driveId,
    itemId: microsoftSharePointCommon.itemId,
    destinationFolderId: Property.Dropdown({
      auth: microsoftSharePointAuth,
      displayName: 'Destination Folder',
      description: 'Pick "Root" for the top level of the library.',
      required: true,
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

        const options: DropdownOption<string>[] = [
            { label: 'Root', value: 'root' }
        ];
        let response: PageCollection = await client
          .api(
            `/sites/${siteId}/drives/${driveId}/root/children?$filter=folder ne null&$select=id,name`
          )
          .get();

        while (response.value.length > 0) {
          for (const item of response.value as DriveItem[]) {
            options.push({
              label: item.name!,
              value: item.id!,
            });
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
    newName: Property.ShortText({
      displayName: 'New Name',
      description: 'Leave empty to keep the original name.',
      placeholder: 'report-copy.docx',
      required: false,
    }),
    conflictBehavior: Property.StaticDropdown({
      displayName: 'If the Name Is Taken',
      description: 'What to do if the destination has an item with this name.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Fail', value: 'fail', description: 'Stop', icon: 'blank' },
          { label: 'Overwrite', value: 'replace', description: 'Replace it', icon: 'file' },
          { label: 'Rename', value: 'rename', description: 'Add a number', icon: 'tag' },
        ],
      },
      defaultValue: 'fail',
    }),
  },
  async run(context) {
    const { siteId, driveId, itemId, destinationFolderId, newName, conflictBehavior } =
      context.propsValue;

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });

    const effectiveDestinationId = destinationFolderId === 'root'
      ? (await client.api(`/drives/${driveId}/root`).get()).id
      : destinationFolderId;

    const body: {
        parentReference: { id?: string };
        name?: string;
    } = {
        parentReference: {
            id: effectiveDestinationId,
        },
    };

    if (newName) {
      body.name = newName;
    }

    let initialResponse;
    try {
      initialResponse = await client
        .api(`/drives/${driveId}/items/${itemId}/copy`)
        .responseType(ResponseType.RAW)
        .query({ '@microsoft.graph.conflictBehavior': conflictBehavior })
        .post(body);
    } catch (error: any) {
      if (error.statusCode === 400) {
        throw new Error(`Invalid request: ${error.message || 'Check your input parameters'}`);
      }
      if (error.statusCode === 403) {
        throw new Error('Insufficient permissions to copy this item. Requires Files.ReadWrite or higher.');
      }
      if (error.statusCode === 404) {
        throw new Error('Source item not found. Please verify the site, drive, and item IDs.');
      }
      throw new Error(`Failed to initiate copy operation: ${error.message || 'Unknown error'}`);
    }

    const monitorUrl = initialResponse.headers.get('Location');
    if (!monitorUrl) {
      throw new Error('Could not get monitor URL from copy operation response.');
    }

    let attempts = polling_timeout_secs * 1000 / polling_delay_ms;
    while (attempts > 0) {
      const monitorResponse = await client.api(monitorUrl).get();
      if (monitorResponse.status === 'completed') {
        return {
          success: true,
          status: 'completed',
          resourceId: monitorResponse.resourceId,
          resourceLocation: monitorResponse.resourceLocation,
        };
      }
      if (monitorResponse.status === 'failed') {
        const errorDetails = monitorResponse.error?.details
          ? monitorResponse.error.details.map((d: any) => d.message || d.code).join(', ')
          : monitorResponse.error?.message || 'Unknown error';
        throw new Error(`Copy operation failed: ${errorDetails}`);
      }
      await delay(polling_delay_ms);
      attempts--;
    }

    throw new Error('Copy operation timed out after 120 seconds.');
  },
});