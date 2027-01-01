import { createAction, Property } from '@activepieces/pieces-framework';
import { stalkchainAuth } from '../auth';
import { stalkchainApi } from '../common/client';

export const tokenSafetyCheck = createAction({
  auth: stalkchainAuth,
  name: 'token_safety_check',
  classification: 'READ',
  displayName: 'Token Safety Check',
  description: 'Checks a Solana token on-chain: holders, LP burn, mint and freeze authority, concentration, snipers and risk score.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get on-chain safety data for one Solana token mint: total holder count, LP burn, live mint/freeze authority, top-10 and developer concentration, sniper and insider share, risk score and named risks, price and liquidity. Use it to answer "is this token safe or a rug". Solana mints only. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    token: Property.ShortText({
      displayName: 'Token Mint Address',
      description: 'The Solana token mint address, e.g. the address shown on Solscan or DexScreener for the token.',
      required: true,
    }),
  },
  async run(context) {
    return await stalkchainApi.callTool({
      apiKey: context.auth.secret_text,
      tool: 'stalkchain_token_onchain',
      body: { token: context.propsValue.token.trim() },
    });
  },
});
