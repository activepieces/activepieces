import { MarkdownVariant, Property, TriggerStrategy, createTrigger } from "@activepieces/pieces-framework";
import { emailOctopusAuth } from '../auth';
import { emailOctopusProps } from "../common/props";
import { emailOctopusUtils } from "../common/utils";
import { emailEventTriggerOutputSchema } from '../output-schemas';

export const emailBouncedTrigger = createTrigger({
    auth: emailOctopusAuth,
    name: 'email_bounced',
    classification: 'READ',
    displayName: 'Email Bounced',
    description: 'Triggers when a campaign email bounces.',
    aiMetadata: {
      description: 'Fires when an EmailOctopus campaign email bounces for a recipient (a contact.bounced webhook event), representing a delivery failure. Can be scoped to a single campaign id, or left unfiltered to catch bounces across all campaigns.',
    },
    propertyGroups: [
        { key: 'source', display: 'section', label: 'Events From', icon: 'filter', props: ['campaign_id'] },
        { key: 'setup', display: 'section', label: 'Webhook Setup', icon: 'send', props: ['liveMarkdown', 'instructions'] },
    ],
    props: {
        campaign_id: emailOctopusProps.campaignId({ required: false }),
        liveMarkdown: Property.MarkDown({
            value: '**Webhook URL**\n```text\n{{webhookUrl}}\n```',
            variant: MarkdownVariant.BORDERLESS,
        }),
        instructions: Property.MarkDown({
            variant: MarkdownVariant.INFO,
            value: '1. In EmailOctopus, go to **API & Integrations > Webhooks**.\n2. Click **Add webhook** and paste the webhook URL above into **URL**.\n3. Select the **Email bounced** event and save.\n\nEmailOctopus allows up to 2 webhooks per team.',
        }),
    },
    outputSchema: emailEventTriggerOutputSchema,
    type: TriggerStrategy.WEBHOOK,
    sampleData: {
        "id": "42636763-73f9-463e-af8b-3f720bb3d889",
        "type": "contact.bounced",
        "list_id": "fa482fa2-5ac4-11ed-9f7a-67da1c836cf8",
        "contact_id": "e3ab8c80-5f65-11ed-835e-030e4bb63150",
        "occurred_at": "2022-11-18T15:20:23+00:00",
        "contact_email_address": "user@example.com",
        "campaign_id": "12345678-1234-1234-1234-123456789abc"
    },

    async onEnable() { return },
    async onDisable() { return },

    async run(context) {
        return emailOctopusUtils.filterWebhookEvents({
            body: context.payload.body,
            type: 'contact.bounced',
            filterKey: 'campaign_id',
            filterValue: context.propsValue.campaign_id,
        });
    },
});
