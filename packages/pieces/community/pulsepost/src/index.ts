import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { pulsepostAuth } from './lib/common/auth';
import { pulsepostApi } from './lib/common/client';
import { createPost } from './lib/actions/create-post';
import { listChannels } from './lib/actions/list-channels';
import { listPosts } from './lib/actions/list-posts';
import { deletePost } from './lib/actions/delete-post';
import { newPost } from './lib/triggers/new-post';

export const pulsepost = createPiece({
  displayName: 'PulsePost',
  description:
    'Social media scheduler: draft, schedule and publish posts to X, Threads, Bluesky, Mastodon, YouTube, TikTok, Telegram and more.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://nindzia.com/icons/icon-512.png',
  categories: [PieceCategory.MARKETING],
  auth: pulsepostAuth,
  authors: ['PulsePostApp'],
  actions: [
    createPost,
    listChannels,
    listPosts,
    deletePost,
    createCustomApiCallAction({
      auth: pulsepostAuth,
      baseUrl: (auth) =>
        auth
          ? pulsepostApi.resolveTarget({
              apiKey: auth.props.api_key,
              baseUrl: auth.props.base_url,
            }).apiBase
          : '',
      authMapping: async (auth) => {
        const target = pulsepostApi.resolveTarget({
          apiKey: auth.props.api_key,
          baseUrl: auth.props.base_url,
        });
        return {
          Authorization: target.v2 ? `Bearer ${target.apiKey}` : target.apiKey,
        };
      },
    }),
  ],
  triggers: [newPost],
});
