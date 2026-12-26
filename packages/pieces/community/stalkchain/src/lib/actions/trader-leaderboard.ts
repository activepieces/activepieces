import { createAction, Property } from '@activepieces/pieces-framework';
import { stalkchainAuth } from '../auth';
import { stalkchainApi } from '../common/client';

export const traderLeaderboard = createAction({
  auth: stalkchainAuth,
  name: 'trader_leaderboard',
  classification: 'SEARCH',
  displayName: 'Get Trader Leaderboard',
  description: 'Lists the top tracked crypto traders ranked by profit for a time window.',
  audience: 'both',
  aiMetadata: {
    description:
      'List tracked traders ranked by realised PnL for a fixed window (24h, 7d, 30d or all time), with handle, PnL, volume, trades, followers and wallets. Use it for "who made the most money"; arbitrary date ranges are not supported. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    window: Property.StaticDropdown({
      displayName: 'Time Window',
      required: true,
      defaultValue: '7d',
      options: {
        disabled: false,
        options: [
          { label: 'Last 24 hours', value: '24h' },
          { label: 'Last 7 days', value: '7d' },
          { label: 'Last 30 days', value: '30d' },
          { label: 'All time', value: 'all' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Number of Traders',
      description: 'How many traders to return (1 to 150).',
      required: false,
      defaultValue: 25,
    }),
    verifiedOnly: Property.Checkbox({
      displayName: 'Verified Traders Only',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const { window, limit, verifiedOnly } = context.propsValue;
    return await stalkchainApi.callTool({
      apiKey: context.auth.secret_text,
      tool: 'stalkchain_fomo_leaderboard',
      body: {
        window,
        limit: limit ?? undefined,
        verifiedOnly: verifiedOnly || undefined,
      },
    });
  },
});
