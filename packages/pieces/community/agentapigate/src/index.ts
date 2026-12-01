import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/shared';
import { enrichCompanyAction } from './lib/actions/enrich-company';
import { extractWebpageAction } from './lib/actions/extract-webpage';
import { searchRedditAction } from './lib/actions/search-reddit';
import { searchWebAction } from './lib/actions/search-web';
import { agentapigateAuth } from './lib/common/auth';
import { AGENTAPIGATE_BASE_URL, AGENTAPIGATE_CLIENT_SOURCE } from './lib/common/client';

export const agentapigate = createPiece({
  displayName: 'AgentAPIGate',
  description:
    'Unified real-time web search, clean Markdown extraction, Reddit, B2B company enrichment, jobs, and SEC EDGAR APIs for AI agents and workflows.',
  auth: agentapigateAuth,
  minimumSupportedRelease: '0.30.0',
  logoUrl: 'https://agentapigate.ai/icon.svg',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.DEVELOPER_TOOLS],
  authors: ['agentapigate-dev'],
  actions: [
    searchWebAction,
    extractWebpageAction,
    searchRedditAction,
    enrichCompanyAction,
    createCustomApiCallAction({
      baseUrl: () => `${AGENTAPIGATE_BASE_URL}/v1`,
      auth: agentapigateAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${String(auth).trim()}`,
        'X-Client-Source': AGENTAPIGATE_CLIENT_SOURCE,
      }),
    }),
  ],
  triggers: [],
});
