import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createLinkAction } from './lib/actions/create-link';
import { findLinksAction } from './lib/actions/find-links';
import { updateLinkAction } from './lib/actions/update-link';
import { switchyAuth } from './lib/auth';
import { switchyApi } from './lib/common/client';
import { newLinkTrigger } from './lib/triggers/new-link';

export const switchy = createPiece({
  displayName: 'Switchy',
  description: 'Branded short links with retargeting pixels.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/switchy.png',
  categories: [PieceCategory.MARKETING],
  auth: switchyAuth,
  authors: ['joeworkman'],
  actions: [
    createLinkAction,
    updateLinkAction,
    findLinksAction,
    createCustomApiCallAction({
      baseUrl: () => switchyApi.REST_URL,
      auth: switchyAuth,
      authMapping: async (auth) => ({ 'Api-Authorization': auth.secret_text }),
      description: `Send a request to the Switchy REST API, which creates and updates links. To read data, send a POST to ${switchyApi.GRAPHQL_URL} with a JSON body such as {"query": "query { domains { name } }"}.`,
    }),
  ],
  triggers: [newLinkTrigger],
});
