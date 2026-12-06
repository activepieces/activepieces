import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { extractData } from './lib/actions/extract-data';
import { fetchUrl } from './lib/actions/fetch-url';
import { mapSiteUrls } from './lib/actions/map-site-urls';
import { searchWeb } from './lib/actions/search-web';
import { sendRequest } from './lib/actions/send-request';
import { stringWebAccessAuth } from './lib/auth';
import { STRING_API_BASE_URL, stringWebAccessClient } from './lib/common/client';

export const stringWebAccess = createPiece({
  displayName: 'String Web Access',
  description: 'Search the web, fetch any URL and map a site as clean, LLM-ready Markdown.',
  auth: stringWebAccessAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/string-web-access.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.DEVELOPER_TOOLS],
  authors: ['asavor'],
  actions: [
    fetchUrl,
    extractData,
    searchWeb,
    mapSiteUrls,
    sendRequest,
    createCustomApiCallAction({
      auth: stringWebAccessAuth,
      baseUrl: () => STRING_API_BASE_URL,
      authMapping: async (auth, propsValue) => {
        stringWebAccessClient.assertApiUrl({ urlProp: propsValue['url'] });
        return { Authorization: `Bearer ${auth.secret_text}` };
      },
    }),
  ],
  triggers: [],
});
