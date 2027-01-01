import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { phishnooAuth } from './lib/common/auth';
import { getScores } from './lib/actions/get-scores';
import { getCampaigns } from './lib/actions/get-campaigns';
import { getProgress } from './lib/actions/get-progress';

export const phishnoo = createPiece({
  displayName: 'Phishnoo Sandbox',
  description:
    'Query synthetic Human Firewall Score metrics from Deep Reporting, phishing simulation campaign aggregates, and training progress from the Phishnoo Sandbox API.',
  auth: phishnooAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://api.phishnoo.nl/assets/phishnoo-icon-256.png',
  categories: [PieceCategory.DEVELOPER_TOOLS],
  authors: ['PangPang83'],
  actions: [
    getScores,
    getCampaigns,
    getProgress,
    createCustomApiCallAction({
      auth: phishnooAuth,
      baseUrl: () => 'https://api.phishnoo.nl/v1',
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [],
});
