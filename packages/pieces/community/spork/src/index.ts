import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import {
  estimateCost,
  extractJson,
  extractMarkdown,
  generateImage,
  getBalance,
  removeBackground,
  renderPdf,
  takeScreenshot,
  transcribeAudio,
  transformImage,
} from './lib/actions/spork-actions';
import { sporkAuth } from './lib/auth';
import { SPORK_API_BASE_URL } from './lib/common/client';

export const spork = createPiece({
  displayName: 'Spork',
  description: 'More tools than you can shake a fork or spoon at.',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://raw.githubusercontent.com/spork-run/spork-plugin/main/assets/spork-icon-512.png',
  categories: [PieceCategory.DEVELOPER_TOOLS],
  authors: ['droplister'],
  auth: sporkAuth,
  actions: [
    takeScreenshot,
    extractMarkdown,
    extractJson,
    renderPdf,
    removeBackground,
    transformImage,
    transcribeAudio,
    generateImage,
    getBalance,
    estimateCost,
    createCustomApiCallAction({
      baseUrl: () => SPORK_API_BASE_URL,
      auth: sporkAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
      props: {
        url: {
          description: `Full URL, or a path relative to ${SPORK_API_BASE_URL}`,
          placeholder: '/v1/balance',
        },
      },
    }),
  ],
  triggers: [],
});
