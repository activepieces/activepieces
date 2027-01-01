import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { stalkchainAuth } from './lib/auth';
import { STALKCHAIN_BASE_URL } from './lib/common/client';
import { tokenSafetyCheck } from './lib/actions/token-safety-check';
import { walletPortfolio } from './lib/actions/wallet-portfolio';
import { traderLeaderboard } from './lib/actions/trader-leaderboard';
import { multiTraderEntries } from './lib/actions/multi-trader-entries';
import { createPriceAlert } from './lib/actions/create-price-alert';

export const stalkchain = createPiece({
  displayName: 'StalkChain',
  description: 'Read-only crypto research data: token safety, wallet portfolios, smart-money trader leaderboards and price alerts.',
  auth: stalkchainAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/stalkchain.png',
  categories: [PieceCategory.BUSINESS_INTELLIGENCE],
  authors: ['antoinersx'],
  actions: [
    tokenSafetyCheck,
    walletPortfolio,
    traderLeaderboard,
    multiTraderEntries,
    createPriceAlert,
    createCustomApiCallAction({
      baseUrl: () => STALKCHAIN_BASE_URL,
      auth: stalkchainAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
      props: {
        url: {
          description: `Full URL, or a path relative to ${STALKCHAIN_BASE_URL}`,
          placeholder: '/api/v1/tools',
        },
      },
    }),
  ],
  triggers: [],
});
