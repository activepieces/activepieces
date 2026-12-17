import { createAction, Property } from '@activepieces/pieces-framework';
import { stalkchainAuth } from '../auth';
import { stalkchainApi } from '../common/client';

export const createPriceAlert = createAction({
  auth: stalkchainAuth,
  name: 'create_price_alert',
  classification: 'WRITE',
  displayName: 'Create Price Alert',
  description: 'Creates a one-time alert that notifies you by email or webhook when a token crosses a price.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a one-time StalkChain alert that fires by email or webhook (Discord, Slack or Telegram URL) when a token goes above or below a USD price. Checked about every 5 minutes, fires once, up to 20 active alerts per account. Each call creates a new alert, so retries duplicate.',
    idempotent: false,
  },
  props: {
    token: Property.ShortText({
      displayName: 'Token Address',
      description: 'The token mint address on Solana, or the 0x... contract address on Ethereum, Base or BNB Chain.',
      required: true,
    }),
    chain: Property.StaticDropdown({
      displayName: 'Chain',
      required: true,
      defaultValue: 'solana',
      options: {
        disabled: false,
        options: [
          { label: 'Solana', value: 'solana' },
          { label: 'Ethereum', value: 'ethereum' },
          { label: 'Base', value: 'base' },
          { label: 'BNB Chain', value: 'bsc' },
        ],
      },
    }),
    direction: Property.StaticDropdown({
      displayName: 'Alert When Price Goes',
      required: true,
      defaultValue: 'price_above',
      options: {
        disabled: false,
        options: [
          { label: 'Above the threshold', value: 'price_above' },
          { label: 'Below the threshold', value: 'price_below' },
        ],
      },
    }),
    priceUsd: Property.Number({
      displayName: 'Price Threshold (USD)',
      required: true,
    }),
    channel: Property.StaticDropdown({
      displayName: 'Delivery',
      description: 'Email goes to the address on your StalkChain account.',
      required: true,
      defaultValue: 'email',
      options: {
        disabled: false,
        options: [
          { label: 'Email', value: 'email' },
          { label: 'Webhook', value: 'webhook' },
        ],
      },
    }),
    webhookUrl: Property.ShortText({
      displayName: 'Webhook URL',
      description: 'Required when Delivery is Webhook: an https Discord, Slack or Telegram bot webhook URL.',
      required: false,
    }),
    note: Property.ShortText({
      displayName: 'Note',
      description: 'A short reminder of why you set this alert (up to 200 characters).',
      required: false,
    }),
  },
  async run(context) {
    const { token, chain, direction, priceUsd, channel, webhookUrl, note } = context.propsValue;
    if (channel === 'webhook' && !webhookUrl) {
      throw new Error('Webhook URL is required when Delivery is Webhook.');
    }
    return await stalkchainApi.callTool({
      apiKey: context.auth.secret_text,
      tool: 'stalkchain_alert_create',
      body: {
        kind: direction,
        token: token.trim(),
        chain,
        priceUsd,
        channel,
        webhookUrl: channel === 'webhook' ? webhookUrl : undefined,
        note: note || undefined,
      },
    });
  },
});
