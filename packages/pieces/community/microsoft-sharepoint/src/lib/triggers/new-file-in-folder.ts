import { microsoftSharePointAuth } from '../auth';
import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client } from '@microsoft/microsoft-graph-client';
import { newFileInFolderOutputSchema } from '../output-schemas';

const clientState = 'activepieces_sharepoint_trigger';

export const newFileInFolderTrigger = createTrigger({
  auth: microsoftSharePointAuth,
  name: 'new_file_in_folder',
  outputSchema: newFileInFolderOutputSchema,
  classification: 'READ',
  displayName: 'New File in Folder',
  description: 'Fires when a new file is created or added in a specific folder.',
  aiMetadata: {
    description: 'Fires when a new file appears directly inside one specific monitored folder of a SharePoint drive (the folder itself, not its subfolders). Each event represents a single newly created or added file with its metadata.',
  },
  props: {
    siteId: microsoftSharePointCommon.siteId,
    driveId: microsoftSharePointCommon.driveId,
    folderId: microsoftSharePointCommon.createFolderDropdown({
      displayName: 'Folder to Monitor',
      description: 'Pick "Root Folder" for the top level of the library.',
      required: true,
      includeRoot: true,
    }),
  },
  type: TriggerStrategy.WEBHOOK,

  sampleData: {
    "id": "01DRYVE_ID_GOES_HERE",
    "name": "Example-Report.docx",
    "webUrl": "https://contoso.sharepoint.com/Shared%20Documents/Example-Report.docx",
    "size": 12345,
    "createdDateTime": "2025-09-26T14:26:12Z",
    "lastModifiedDateTime": "2025-09-26T14:26:12Z",
    "file": {
      "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    },
    "parentReference": {
      "driveId": "DRIVE_ID_HERE",
      "id": "PARENT_FOLDER_ID_HERE",
      "path": "/drives/DRIVE_ID_HERE/root:/Shared Documents"
    }
  },

  async onEnable(context) {
    const { siteId, driveId, folderId } = context.propsValue;
    
    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
      authProvider: {
        getAccessToken: () => Promise.resolve(context.auth.access_token),
      },
      baseUrl: getGraphBaseUrl(cloud),
    });

    try {
      const effectiveFolderId = folderId === 'root'
          ? (await client.api(`/drives/${driveId}/root`).get()).id
          : folderId;

      const expirationDateTime = new Date();
      expirationDateTime.setDate(expirationDateTime.getDate() + 2); 

      const subscription = await client.api('/subscriptions').post({
        changeType: 'created',
        notificationUrl: context.webhookUrl,
        resource: `/sites/${siteId}/drive/items/${effectiveFolderId}/children`,
        expirationDateTime: expirationDateTime.toISOString(),
        clientState: clientState,
      });

      await context.store.put('subscriptionId', subscription.id);
    } catch (error: any) {
      throw new Error(`Failed to create subscription: ${error.message || 'Unknown error'}`);
    }
  },

  async onDisable(context) {
    const subscriptionId = await context.store.get<string>('subscriptionId');
    if (subscriptionId) {
      const cloud = context.auth.props?.['cloud'] as string | undefined;
      const client = Client.initWithMiddleware({
        authProvider: {
          getAccessToken: () => Promise.resolve(context.auth.access_token),
        },
        baseUrl: getGraphBaseUrl(cloud),
      });
      try {
        await client.api(`/subscriptions/${subscriptionId}`).delete();
      } catch (error) {
        console.warn(`Error deleting subscription ${subscriptionId}:`, error);
      }
    }
    await context.store.delete('subscriptionId');
  },

  async run(context) {

    const notifications = (context.payload.body as { value: any[] })?.value;

    if (!notifications || !Array.isArray(notifications)) {
      return [];
    }

    const validNotifications = notifications.filter(
      (notif) => notif.clientState === clientState
    );
    if (validNotifications.length === 0) {
      return [];
    }

    const cloud = context.auth.props?.['cloud'] as string | undefined;
    const client = Client.initWithMiddleware({
        authProvider: {
          getAccessToken: () => Promise.resolve(context.auth.access_token),
        },
        baseUrl: getGraphBaseUrl(cloud),
      });

    const newFilePayloads = [];
    for (const notification of validNotifications) {
        try {
          const newFile = await client.api(notification.resource).get();
          if (newFile.file) { 
              newFilePayloads.push(newFile);
          }
        } catch (error) {
          console.error('Error fetching file from notification:', error);
        }
    }
    return newFilePayloads;
  },
});