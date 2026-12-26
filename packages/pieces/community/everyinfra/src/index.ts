import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { everyinfraAuth } from './lib/auth';
import { EVERYINFRA_API_BASE_URL } from './lib/common/client';
import { callPlatformData } from './lib/actions/call-platform-data';
import { xiaohongshuWorkflow } from './lib/actions/xiaohongshu-workflow';
import { pinduoduoWorkflow } from './lib/actions/pinduoduo-workflow';
import { extractVideoTranscript } from './lib/actions/extract-video-transcript';
import { webSearch } from './lib/actions/web-search';

export const everyinfra = createPiece({
  displayName: 'EveryInfra',
  description:
    'One API key for structured public data across 145 platforms (1,232 APIs incl. Xiaohongshu & Pinduoduo), 9 platform-native video transcript endpoints, and 17 live web search tools.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://everyinfra.com/favicon.svg',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.DEVELOPER_TOOLS],
  authors: ['xiaoxihexiaoyu'],
  auth: everyinfraAuth,
  actions: [
    callPlatformData,
    xiaohongshuWorkflow,
    pinduoduoWorkflow,
    extractVideoTranscript,
    webSearch,
    createCustomApiCallAction({
      baseUrl: () => EVERYINFRA_API_BASE_URL,
      auth: everyinfraAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth}`,
      }),
    }),
  ],
  triggers: [],
});
