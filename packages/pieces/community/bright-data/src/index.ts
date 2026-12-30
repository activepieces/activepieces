import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { findScrapersAction } from './lib/actions/find-scrapers';
import { getScraperResultsAction } from './lib/actions/get-scraper-results';
import { readWebPageAction } from './lib/actions/read-web-page';
import { runScraperAction } from './lib/actions/run-scraper';
import { searchWebAction } from './lib/actions/search-web';
import { brightDataAuth } from './lib/auth';
import { brightDataApiCall } from './lib/common/api-call';
import { BRIGHT_DATA_API_URL, BRIGHT_DATA_REQUEST_URL } from './lib/common/client';

export const brightData = createPiece({
  displayName: 'Bright Data',
  description: 'Live web data for flows and AI agents: search the web, read any public page, and get structured data from 1,200+ sites.',
  auth: brightDataAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/bright-data.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.PRODUCTIVITY],
  authors: ['danielsha-brd'],
  actions: [
    searchWebAction,
    readWebPageAction,
    runScraperAction,
    getScraperResultsAction,
    findScrapersAction,
    createCustomApiCallAction({
      baseUrl: () => BRIGHT_DATA_API_URL,
      auth: brightDataAuth,
      authMapping: async (auth, propsValue) => brightDataApiCall.authHeaders({ apiKey: auth.secret_text, url: propsValue['url'] }),
      props: {
        url: {
          description: `A path such as /zone/get_active_zones, or a full URL on ${BRIGHT_DATA_API_URL} or ${BRIGHT_DATA_REQUEST_URL} (search and page requests). Your API key is only sent there.`,
        },
      },
    }),
  ],
  triggers: [],
});
