import { microsoftSharePointAuth } from '../auth';
import {
  createTrigger,
  TriggerStrategy,
  WebhookHandshakeStrategy,
  WebhookRenewStrategy,
} from '@activepieces/pieces-framework';
import { microsoftSharePointCommon } from '../common';
import { ListItem } from '@microsoft/microsoft-graph-types';
import { updatedListItemOutputSchema } from '../output-schemas';
import { graphSubscription } from '../common/graph-subscription';
import { microsoftSharePointClient } from '../common/client';

const clientState = 'activepieces_sharepoint_updated_list_item_trigger';

export const updatedListItemTrigger = createTrigger({
  auth: microsoftSharePointAuth,
  name: 'updated_list_item',
  outputSchema: updatedListItemOutputSchema,
  classification: 'READ',
  displayName: 'Updated List Item',
  description: 'Fires when an existing item in a SharePoint list is updated.',
  aiMetadata: {
    description: 'Fires when an existing item in one specific SharePoint list on a given site is modified. Each event represents the updated list item with its current fields; newly created items are not the focus (use New List Item for creations).',
  },
  props: {
    siteId: microsoftSharePointCommon.siteId,
    listId: microsoftSharePointCommon.listId,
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
    "id": "2",
    "createdDateTime": "2025-09-26T14:10:00Z",
    "lastModifiedDateTime": "2025-09-26T14:38:00Z",
    "webUrl": "https://contoso.sharepoint.com/sites/MySite/Lists/MyTasks/2_.000",
    "fields": {
        "@odata.etag": "\"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx,2\"",
        "id": "2",
        "Title": "Complete Project Proposal",
        "Status": "In Progress",
        "Priority": "High",
        "DueDate": "2025-10-05T00:00:00Z"
    }
  },

  async onHandshake(context) {
    return graphSubscription.handshake(context);
  },

  async onEnable(context) {
    const { siteId, listId } = context.propsValue;
    const client = microsoftSharePointClient.create({ auth: context.auth });
    const { deltaLink } = await graphSubscription.readDelta({
      client,
      link: `/sites/${siteId}/lists/${listId}/items/delta?token=latest&$expand=fields`,
    });
    const subscriptionId = await graphSubscription
      .create({
        client,
        resource: `/sites/${siteId}/lists/${listId}`,
        notificationUrl: context.webhookUrl,
        clientState,
      })
      .catch((error: Error) => {
        throw new Error(`Failed to create subscription: ${error.message}`);
      });
    await context.store.put('subscriptionId', subscriptionId);
    await context.store.put('deltaLink', deltaLink);
  },

  async onDisable(context) {
    const subscriptionId = await context.store.get<string>('subscriptionId');
    if (subscriptionId) {
      await graphSubscription.remove({ client: microsoftSharePointClient.create({ auth: context.auth }), subscriptionId });
    }
    await context.store.delete('subscriptionId');
    await context.store.delete('deltaLink');
  },

  async onRenew(context) {
    const subscriptionId = await context.store.get<string>('subscriptionId');
    if (subscriptionId) {
      await graphSubscription.renew({ client: microsoftSharePointClient.create({ auth: context.auth }), subscriptionId });
    }
  },

  async run(context) {
    const deltaLink = await context.store.get<string>('deltaLink');
    if (!deltaLink || !graphSubscription.hasNotificationFor({ body: context.payload.body, clientState })) {
      return [];
    }
    const { items, deltaLink: nextDeltaLink } = await graphSubscription.readDelta<ChangedListItem>({
      client: microsoftSharePointClient.create({ auth: context.auth }),
      link: deltaLink,
    });
    await context.store.put('deltaLink', nextDeltaLink);
    return items.filter((item) => !item.deleted && item.createdDateTime !== item.lastModifiedDateTime);
  },
});

type ChangedListItem = ListItem & { deleted?: { state?: string } };
