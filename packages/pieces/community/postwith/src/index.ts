import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { addMediaFromLinkAction } from './lib/actions/add-media-from-link';
import { cancelPostAction } from './lib/actions/cancel-post';
import { createPostAction } from './lib/actions/create-post';
import { getPostAction } from './lib/actions/get-post';
import { listAccountsAction } from './lib/actions/list-accounts';
import { schedulePostAction } from './lib/actions/schedule-post';
import { postwithAuth } from './lib/common/auth';
import { POSTWITH_API } from './lib/common/client';

export const postwith = createPiece({
  displayName: 'Postwith',
  description:
    'Schedule posts to Instagram, Facebook, TikTok, YouTube, Pinterest, Threads and LinkedIn.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://postwith.app/brand/app-icon.svg',
  categories: [PieceCategory.MARKETING],
  auth: postwithAuth,
  authors: ['postwith'],
  actions: [
    createPostAction,
    schedulePostAction,
    getPostAction,
    cancelPostAction,
    addMediaFromLinkAction,
    listAccountsAction,
    createCustomApiCallAction({
      baseUrl: () => POSTWITH_API,
      auth: postwithAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [],
});

export { postwithAuth } from './lib/common/auth';
