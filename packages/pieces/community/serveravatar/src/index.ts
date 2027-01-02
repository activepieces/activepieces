import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { applicationActions } from './lib/actions/applications';
import { backupActions } from './lib/actions/backups';
import { cronActions } from './lib/actions/cron';
import { databaseActions } from './lib/actions/databases';
import { domainAndSslActions } from './lib/actions/domains-ssl';
import { serverActions } from './lib/actions/servers';
import { stagingAndCloneActions } from './lib/actions/staging';
import { userActions } from './lib/actions/users';
import { wordpressActions } from './lib/actions/wordpress';
import { serveravatarAuth } from './lib/auth';
import { serveravatarApi } from './lib/common/client';
import { serveravatarTriggers } from './lib/triggers/events';

export const serveravatar = createPiece({
  displayName: 'ServerAvatar',
  description: 'Manage servers, sites, domains, SSL certificates, databases and backups on ServerAvatar.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/serveravatar.png',
  categories: [PieceCategory.DEVELOPER_TOOLS],
  auth: serveravatarAuth,
  authors: ['joeworkman'],
  actions: [
    ...serverActions,
    ...applicationActions,
    ...domainAndSslActions,
    ...databaseActions,
    ...userActions,
    ...backupActions,
    ...cronActions,
    ...wordpressActions,
    ...stagingAndCloneActions,
    createCustomApiCallAction({
      baseUrl: () => serveravatarApi.BASE_URL,
      auth: serveravatarAuth,
      authMapping: async (auth) => serveravatarApi.authHeaders(auth.secret_text),
    }),
  ],
  triggers: serveravatarTriggers,
});
