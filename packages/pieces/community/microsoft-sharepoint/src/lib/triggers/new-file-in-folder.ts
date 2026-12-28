import { microsoftSharePointAuth } from '../auth';
import {
  createTrigger,
  TriggerStrategy,
  WebhookHandshakeStrategy,
  WebhookRenewStrategy,
} from '@activepieces/pieces-framework';
import { microsoftSharePointCommon } from '../common';
import { DriveItem } from '@microsoft/microsoft-graph-types';
import dayjs from 'dayjs';
import { graphSubscription } from '../common/graph-subscription';
import { microsoftSharePointClient } from '../common/client';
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
  handshakeConfiguration: {
    strategy: WebhookHandshakeStrategy.QUERY_PRESENT,
    paramName: 'validationToken',
  },
  renewConfiguration: {
    strategy: WebhookRenewStrategy.CRON,
    cronExpression: '0 */12 * * *',
  },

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

  async onHandshake(context) {
    return graphSubscription.handshake(context);
  },

  async onEnable(context) {
    const { driveId, folderId } = context.propsValue;
    const client = microsoftSharePointClient.create({ auth: context.auth });
    const watchedFolderId = folderId === 'root'
      ? (await client.api(`/drives/${driveId}/root`).select('id').get()).id
      : folderId;
    const { deltaLink } = await graphSubscription.readDelta({
      client,
      link: `/drives/${driveId}/root/delta?token=latest`,
    });
    const subscriptionId = await graphSubscription
      .create({
        client,
        resource: `/drives/${driveId}/root`,
        notificationUrl: context.webhookUrl,
        clientState,
      })
      .catch((error: Error) => {
        throw new Error(`Failed to create subscription: ${error.message}`);
      });
    await context.store.put('subscriptionId', subscriptionId);
    await context.store.put('deltaLink', deltaLink);
    await context.store.put('folderId', watchedFolderId);
    await context.store.put('checkedAt', dayjs().toISOString());
  },

  async onDisable(context) {
    const subscriptionId = await context.store.get<string>('subscriptionId');
    if (subscriptionId) {
      await graphSubscription.remove({ client: microsoftSharePointClient.create({ auth: context.auth }), subscriptionId });
    }
    await context.store.delete('subscriptionId');
    await context.store.delete('deltaLink');
    await context.store.delete('folderId');
    await context.store.delete('checkedAt');
  },

  async onRenew(context) {
    const subscriptionId = await context.store.get<string>('subscriptionId');
    if (subscriptionId) {
      await graphSubscription.renew({ client: microsoftSharePointClient.create({ auth: context.auth }), subscriptionId });
    }
  },

  async run(context) {
    const deltaLink = await context.store.get<string>('deltaLink');
    const folderId = await context.store.get<string>('folderId');
    const checkedAt = await context.store.get<string>('checkedAt');
    if (!deltaLink || !folderId || !graphSubscription.hasNotificationFor({ body: context.payload.body, clientState })) {
      return [];
    }
    const { driveId } = context.propsValue;
    const client = microsoftSharePointClient.create({ auth: context.auth });
    const startedAt = dayjs().toISOString();
    const { items, deltaLink: nextDeltaLink } = await graphSubscription.readDelta<ChangedDriveItem>({ client, link: deltaLink });
    const newFiles = items.filter(
      (item) =>
        item.file &&
        !item.deleted &&
        item.parentReference?.id === folderId &&
        (!checkedAt || dayjs(item.createdDateTime).isAfter(checkedAt)),
    );
    await context.store.put('deltaLink', nextDeltaLink);
    await context.store.put('checkedAt', startedAt);
    return Promise.all(newFiles.map((item) => client.api(`/drives/${driveId}/items/${item.id}`).get()));
  },
});

type ChangedDriveItem = DriveItem & { deleted?: { state?: string } };
