import { createTrigger, MarkdownVariant, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { instantlyAiAuth } from '../auth';

export const campaignStatusChangedTrigger = createTrigger({
  auth: instantlyAiAuth,
  name: 'campaign_status_changed',
  classification: 'READ',
  displayName: 'Campaign Status Changed',
  description: 'Triggers when a campaign is completed.',
  aiMetadata: {
    description: 'Fires when an Instantly campaign changes status (for example completed or paused), delivering the campaign event details. Requires a webhook to be configured manually in Instantly settings pointing at the provided webhook URL.',
  },
  props: {
    md: Property.MarkDown({
      variant: MarkdownVariant.INFO,
      value: `To use this trigger, add a webhook in Instantly:

1. In Instantly, open **Settings** → **Integrations** → **Webhooks**.
2. Click **Add Webhook** and paste this URL:
   \`\`\`text
   {{webhookUrl}}
   \`\`\`
3. Pick the campaign and the **Campaign Completed** event, then save.`,
    }),
  },
  type: TriggerStrategy.WEBHOOK,
  sampleData: {
    timestamp: "2023-08-22T15:45:30.123Z",
    event_type: "campaign_completed",
    campaign_name: "Product Demo Campaign",
    workspace: "workspace_123456",
    campaign_id: "campaign_789012"
  },
  async onEnable() {
  },
  async onDisable() {
  },
  async run(context) {
    return [context.payload.body];
  },
});
