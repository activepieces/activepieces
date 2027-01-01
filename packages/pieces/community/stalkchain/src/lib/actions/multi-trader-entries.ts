import { createAction, Property } from '@activepieces/pieces-framework';
import { stalkchainAuth } from '../auth';
import { stalkchainApi } from '../common/client';

export const multiTraderEntries = createAction({
  auth: stalkchainAuth,
  name: 'multi_trader_entries',
  classification: 'SEARCH',
  displayName: 'Find Multi-Trader Entries',
  description: 'Finds tokens that several tracked traders bought (or sold) within the same recent window.',
  audience: 'both',
  aiMetadata: {
    description:
      'Find tokens that at least N distinct tracked traders bought (or sold) within the last X minutes, with the traders, first and last entry time and chain. Use it to spot coordinated smart-money entries. The response states which time range was actually covered. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    windowMinutes: Property.Number({
      displayName: 'Look-back Window (minutes)',
      description: 'How far back to look, from 1 to 1440 minutes.',
      required: true,
      defaultValue: 60,
    }),
    minTraders: Property.Number({
      displayName: 'Minimum Traders',
      description: 'Only return tokens entered by at least this many distinct traders (2 to 50).',
      required: true,
      defaultValue: 3,
    }),
    side: Property.StaticDropdown({
      displayName: 'Side',
      required: false,
      defaultValue: 'buy',
      options: {
        disabled: false,
        options: [
          { label: 'Buys', value: 'buy' },
          { label: 'Sells', value: 'sell' },
        ],
      },
    }),
    chain: Property.StaticDropdown({
      displayName: 'Chain',
      description: 'Leave empty to include every chain.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Solana', value: 'solana' },
          { label: 'Robinhood Chain', value: 'robinhood' },
          { label: 'Base', value: 'base' },
          { label: 'BNB Chain', value: 'bsc' },
          { label: 'Ethereum', value: 'eth' },
          { label: 'Monad', value: 'monad' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Maximum Tokens',
      description: 'How many tokens to return (1 to 50).',
      required: false,
      defaultValue: 20,
    }),
  },
  async run(context) {
    const { windowMinutes, minTraders, side, chain, limit } = context.propsValue;
    return await stalkchainApi.callTool({
      apiKey: context.auth.secret_text,
      tool: 'stalkchain_fomo_multi_trader_entries',
      body: {
        windowMinutes,
        minTraders,
        side: side ?? undefined,
        chain: chain ?? undefined,
        limit: limit ?? undefined,
      },
    });
  },
});
