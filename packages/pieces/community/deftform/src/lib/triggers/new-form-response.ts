import { createTrigger, TriggerStrategy, Property } from '@activepieces/pieces-framework';
import { deftformAuth } from '../auth';

const setupMarkdown = `
**Set up the webhook in Deftform**
1. Go to **Settings → Connections** (https://deftform.com/settings/connect) and find **Webhook**.
2. Click **ADD ENDPOINT**, paste this URL and save:
\`\`\`text
{{webhookUrl}}
\`\`\`
3. Open the form you want to watch, edit it and add this webhook as a connection.

The flow runs for every form that has this webhook added.
`;

export const newFormResponseTrigger = createTrigger({
    auth: deftformAuth,
    name: 'new_form_response',
    classification: 'READ',
    displayName: 'New Form Response',
    description: 'Triggers instantly when a new response is submitted to a Deftform form.',
    aiMetadata: {
        description: 'Fires when a new response is submitted to a watched Deftform form, delivering the submitted answers. Requires a webhook endpoint to be configured manually in the Deftform workspace settings and enabled on the target form.',
    },
    props: {
        instructions: Property.MarkDown({ value: setupMarkdown }),
    },
    sampleData: {
        id: '9f8e7d6c-5b4a-4938-8271-605f4e3d2c1b',
        number: 42,
        number_formatted: '42',
        form_id: '1a2b3c4d-5e6f-4081-92a3-b4c5d6e7f809',
        form_name: 'Contact form',
        referrer: null,
        data: [
            [
                { label: 'Full name', response: 'John Doe', uuid: '6403fc2b-6d52-4231-b63f-db6ea9f651dd', custom_key: 'full_name' },
                { label: 'Email address', response: 'john@example.com', uuid: '6403fc2b-6d52-4231-b63f-db6ea9f651de', custom_key: 'email_address' },
            ],
        ],
    },
    type: TriggerStrategy.WEBHOOK,
    async onEnable(_context) {
        // Webhook URL is pasted manually into Deftform workspace settings.
    },
    async onDisable(_context) {
        // Nothing to unregister.
    },
    async run(context) {
        return [context.payload.body];
    },
});
