import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { getCoverageAction } from './lib/actions/get-coverage';
import { searchLenderAction } from './lib/actions/search-lender';
import { searchLiensAction } from './lib/actions/search-liens';
import { verifyBusinessAction } from './lib/actions/verify-business';
import { clerkfieldAuth } from './lib/auth';
import { clerkfieldBaseUrl } from './lib/common/client';

export const clerkfield = createPiece({
  displayName: 'Clerkfield',
  description: 'Verify U.S. businesses against official state registries and search UCC liens by business or by lender.',
  auth: clerkfieldAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/clerkfield.png',
  categories: [PieceCategory.BUSINESS_INTELLIGENCE],
  authors: ['bramontiventures'],
  actions: [
    verifyBusinessAction,
    searchLiensAction,
    searchLenderAction,
    getCoverageAction,
    createCustomApiCallAction({
      auth: clerkfieldAuth,
      baseUrl: () => clerkfieldBaseUrl,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
      props: {
        url: {
          description: `Full URL, or a path relative to ${clerkfieldBaseUrl}. API reference: https://clerkfield.com/docs`,
          placeholder: '/v1/coverage',
        },
      },
    }),
  ],
  triggers: [],
});
