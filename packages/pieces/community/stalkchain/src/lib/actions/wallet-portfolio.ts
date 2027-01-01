import { createAction, Property } from '@activepieces/pieces-framework';
import { stalkchainAuth } from '../auth';
import { stalkchainApi } from '../common/client';

export const walletPortfolio = createAction({
  auth: stalkchainAuth,
  name: 'wallet_portfolio',
  classification: 'READ',
  displayName: 'Get Wallet Portfolio',
  description: 'Gets every token a wallet holds and its USD value across Solana and EVM chains.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get the holdings and USD net worth of any wallet address (0x... EVM or base58 Solana) across Ethereum, Base, BNB Chain, Monad, HyperEVM, Robinhood Chain and Solana, with a per-chain breakdown. Use it for any raw address, tracked trader or not. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    wallet: Property.ShortText({
      displayName: 'Wallet Address',
      description: 'A 0x... address for EVM chains or a base58 address for Solana.',
      required: true,
    }),
    chains: Property.StaticMultiSelectDropdown({
      displayName: 'Chains',
      description: 'Chains to check. Leave empty to check all of them.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Solana', value: 'solana' },
          { label: 'Ethereum', value: 'ethereum' },
          { label: 'Base', value: 'base' },
          { label: 'BNB Chain', value: 'bsc' },
          { label: 'Monad', value: 'monad' },
          { label: 'HyperEVM (Hyperliquid)', value: 'hyperliquid' },
          { label: 'Robinhood Chain', value: 'robinhood' },
        ],
      },
    }),
    minValueUsd: Property.Number({
      displayName: 'Minimum Value (USD)',
      description: 'Hide holdings worth less than this amount.',
      required: false,
    }),
  },
  async run(context) {
    const { wallet, chains, minValueUsd } = context.propsValue;
    return await stalkchainApi.callTool({
      apiKey: context.auth.secret_text,
      tool: 'stalkchain_wallet_portfolio',
      body: {
        wallet: wallet.trim(),
        chains: chains && chains.length > 0 ? chains : undefined,
        minValueUsd: minValueUsd ?? undefined,
      },
    });
  },
});
