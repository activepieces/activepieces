import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { addSubscriberTagAction } from './lib/actions/add-subscriber-tag';
import { getNotificationStatisticsAction } from './lib/actions/get-notification-statistics';
import { getSubscriberAction } from './lib/actions/get-subscriber';
import { removeSubscriberTagAction } from './lib/actions/remove-subscriber-tag';
import { sendPushNotificationAction } from './lib/actions/send-push-notification';
import { setSubscriberAliasAction } from './lib/actions/set-subscriber-alias';
import { gravitecAuth } from './lib/auth';
import { gravitecApi } from './lib/common/client';

export const gravitec = createPiece({
  displayName: 'Gravitec',
  description: 'Send web push notifications to the subscribers of your site.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/gravitec.png',
  categories: [PieceCategory.MARKETING, PieceCategory.COMMUNICATION],
  auth: gravitecAuth,
  authors: ['joeworkman'],
  actions: [
    sendPushNotificationAction,
    getNotificationStatisticsAction,
    getSubscriberAction,
    setSubscriberAliasAction,
    addSubscriberTagAction,
    removeSubscriberTagAction,
    createCustomApiCallAction({
      baseUrl: () => gravitecApi.BASE_URL,
      auth: gravitecAuth,
      authMapping: async (auth) => gravitecApi.authHeader(auth),
    }),
  ],
  triggers: [],
});
