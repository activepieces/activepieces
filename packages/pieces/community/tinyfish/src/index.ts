import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { tinyfishAuth } from './lib/auth';
import { fetchAction } from './lib/actions/fetch';
import { runAgentAction } from './lib/actions/run-agent';
import { searchAction } from './lib/actions/search';
import { TINYFISH_AGENT_URL } from './lib/common/client';

export const tinyfish = createPiece({
  displayName: 'TinyFish',
  description:
    'Web search, page fetching and browser automation for AI agents: search the live web, read any URL as clean Markdown, and run web agents in cloud browsers.',
  auth: tinyfishAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/tinyfish.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  authors: ['KeithZhai'],
  actions: [
    searchAction,
    fetchAction,
    runAgentAction,
    createCustomApiCallAction({
      baseUrl: () => TINYFISH_AGENT_URL,
      auth: tinyfishAuth,
      authMapping: async (auth) => ({
        'X-API-Key': auth.secret_text,
      }),
    }),
  ],
  triggers: [],
});
