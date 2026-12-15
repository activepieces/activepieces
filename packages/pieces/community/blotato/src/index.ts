import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { blotatoAuth } from './lib/common/auth';
import {
  assertBlotatoUrl,
  BLOTATO_API_BASE_URL,
  getApiKey,
} from './lib/common/client';
import { createPost } from './lib/actions/create-post';
import { getPostStatus } from './lib/actions/get-post-status';
import { listPosts } from './lib/actions/list-posts';
import { findPost } from './lib/actions/find-post';
import { getPublishedPost } from './lib/actions/get-published-post';
import { uploadMedia } from './lib/actions/upload-media';
import { uploadFile } from './lib/actions/upload-file';
import { listAccounts } from './lib/actions/list-accounts';
import { listSubaccounts } from './lib/actions/list-subaccounts';
import { listPinterestBoards } from './lib/actions/list-pinterest-boards';
import { getUser } from './lib/actions/get-user';
import { getUsage } from './lib/actions/get-usage';

export const blotato = createPiece({
  displayName: 'Blotato',
  description:
    'Blotato offers social media APIs for AI agents to schedule posts, comment-to-DM automations, AI images and videos, and analytics.',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/blotato.png',
  categories: [PieceCategory.PRODUCTIVITY, PieceCategory.MARKETING],
  auth: blotatoAuth,
  authors: ['mrdainami'],
  actions: [
    createPost,
    getPostStatus,
    listPosts,
    findPost,
    getPublishedPost,
    uploadMedia,
    uploadFile,
    listAccounts,
    listSubaccounts,
    listPinterestBoards,
    getUser,
    getUsage,
    createCustomApiCallAction({
      baseUrl: () => BLOTATO_API_BASE_URL,
      auth: blotatoAuth,
      authMapping: async (auth, propsValue) => {
        if (propsValue?.['followRedirects'] !== false) {
          throw new Error(
            'Set Follow redirects to false. Redirects must stay disabled so your Blotato API key is never forwarded to another host.',
          );
        }
        const urlProp = propsValue['url'];
        const rawUrl =
          typeof urlProp === 'object' &&
          urlProp !== null &&
          'url' in urlProp &&
          typeof urlProp.url === 'string'
            ? urlProp.url
            : '';
        assertBlotatoUrl(rawUrl);
        return {
          'blotato-api-key': getApiKey(auth),
        };
      },
      props: {
        url: {
          description: `Relative path (for example /users/me) or a URL on ${BLOTATO_API_BASE_URL}. Other hosts are blocked to protect your API key.`,
          placeholder: '/users/me',
        },
        followRedirects: {
          defaultValue: false,
          description:
            'Disabled for security: redirecting an authenticated request could leak your Blotato API key.',
        },
      },
    }),
  ],
  triggers: [],
});

export { blotatoAuth } from './lib/common/auth';
