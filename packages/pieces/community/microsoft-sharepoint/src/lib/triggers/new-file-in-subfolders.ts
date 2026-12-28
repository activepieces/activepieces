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
import { newFileInSubfoldersOutputSchema } from '../output-schemas';

const clientState = 'activepieces_sharepoint_subfolder_trigger';

export const newFileInSubfoldersTrigger = createTrigger({
  auth: microsoftSharePointAuth,
  name: 'new_file_in_subfolders',
  outputSchema: newFileInSubfoldersOutputSchema,
  classification: 'READ',
  displayName: 'New File in Subfolders',
  description: 'Triggers when a file is added to a direct subfolder of a folder.',
  aiMetadata: {
    description: 'Fires when a new file is added to any of the immediate (first-level) subfolders of a chosen parent folder in a SharePoint drive. Each event represents one newly added file.',
  },
  props: {
    siteId: microsoftSharePointCommon.siteId,
    driveId: microsoftSharePointCommon.driveId,
    parentFolderId: microsoftSharePointCommon.createFolderDropdown({
      displayName: 'Parent Folder',
      description: 'The folder whose direct subfolders are watched.',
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
    "name": "New-File-In-Subfolder.pdf",
    "webUrl": "https://contoso.sharepoint.com/Shared%20Documents/SubfolderA/New-File-In-Subfolder.pdf",
    "size": 54321,
    "createdDateTime": "2025-09-26T14:30:00Z",
    "lastModifiedDateTime": "2025-09-26T14:30:00Z",
    "file": { "mimeType": "application/pdf" },
    "parentReference": { "id": "SUBFOLDER_ID_HERE" }
  },

  async onHandshake(context) {
    return graphSubscription.handshake(context);
  },

  async onEnable(context) {
    const { driveId, parentFolderId } = context.propsValue;
    const client = microsoftSharePointClient.create({ auth: context.auth });
    const folderId = parentFolderId === 'root'
      ? (await client.api(`/drives/${driveId}/root`).select('id').get()).id
      : parentFolderId;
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
    await context.store.put('folderId', folderId);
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
    const subfolders = await graphSubscription.readDelta<DriveItem>({
      client,
      link: `/drives/${driveId}/items/${folderId}/children?$select=id,folder&$top=999`,
    });
    const subfolderIds = new Set(subfolders.items.filter((item) => item.folder && item.id).map((item) => item.id));
    const newFiles = items.filter(
      (item) =>
        item.file &&
        !item.deleted &&
        subfolderIds.has(item.parentReference?.id ?? '') &&
        (!checkedAt || dayjs(item.createdDateTime).isAfter(checkedAt)),
    );
    await context.store.put('deltaLink', nextDeltaLink);
    await context.store.put('checkedAt', startedAt);
    return Promise.all(newFiles.map((item) => client.api(`/drives/${driveId}/items/${item.id}`).get()));
  },
});

type ChangedDriveItem = DriveItem & { deleted?: { state?: string } };
