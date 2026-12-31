import { stripeApi } from '../common/api';
import { stripeClient } from '../common/client';
import { createTrigger } from '@activepieces/pieces-framework';
import { TriggerStrategy } from '@activepieces/pieces-framework';

import { stripeAuth } from '../auth';
import { HttpMethod } from '@activepieces/pieces-common';
import { isEmpty } from '@activepieces/pieces-framework';

import { customerOutputSchema } from '../output-schemas';
export const stripeNewCustomer = createTrigger({
  auth: stripeAuth,
  name: 'new_customer',
  classification: 'READ',
  displayName: 'New Customer',
  description: 'Fires when a customer is created.',
  aiMetadata: {
    description:
      'Fires when a new customer is created in Stripe (the customer.created event), emitting the new customer record. Use to react to customer onboarding, such as syncing them to a CRM or sending a welcome flow.',
  },
  props: {},
  outputSchema: customerOutputSchema,
  sampleData: {
    id: 'cus_NGtyEf4hNGTj3p',
    object: 'customer',
    address: null,
    balance: 0,
    created: 1675180509,
    currency: null,
    default_currency: null,
    default_source: null,
    delinquent: false,
    description: null,
    discount: null,
    email: 'jane@example.com',
    invoice_prefix: 'B7162248',
    invoice_settings: {
      custom_fields: null,
      default_payment_method: null,
      footer: null,
      rendering_options: null,
    },
    livemode: false,
    metadata: {},
    name: 'John Doe',
    next_invoice_sequence: 1,
    phone: null,
    preferred_locales: [],
    shipping: null,
    tax_exempt: 'none',
    test_clock: null,
  },
  type: TriggerStrategy.WEBHOOK,
  async onEnable(context) {
    const webhook = await stripeApi.subscribeWebhook({
      auth: context.auth,
      eventName: 'customer.created',
      webhookUrl: context.webhookUrl,
    });
    await context.store.put<WebhookInformation>('_new_customer_trigger', {
      webhookId: webhook.id,
    });
  },
  async onDisable(context) {
    const response = await context.store?.get<WebhookInformation>(
      '_new_customer_trigger'
    );
    if (response !== null && response !== undefined) {
      await stripeApi.unsubscribeWebhook({
        auth: context.auth,
        webhookId: response.webhookId,
      });
    }
  },
  async test(context) {
    const response = await stripeClient.request<{ data: { id: string }[] }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/customers',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Stripe-Version': '2026-02-25.clover',
      },
      query: {
        limit: '5',
      },
    });

    if (isEmpty(response) || isEmpty(response.data)) return [];

    return response.data;
  },
  async run(context) {
    const payloadBody = context.payload.body as PayloadBody;
    return [payloadBody.data.object];
  },
});

type PayloadBody = {
  data: {
    object: unknown;
  };
};

interface WebhookInformation {
  webhookId: string;
}
