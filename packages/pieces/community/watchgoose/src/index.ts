import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { WATCHGOOSE_API_BASE } from './lib/common/client';
import { listChecks } from './lib/actions/list-checks.action';
import { getCheck } from './lib/actions/get-check.action';
import { createCheck } from './lib/actions/create-check.action';
import { sendPing } from './lib/actions/send-ping.action';
import { pauseCheck } from './lib/actions/pause-check.action';
import { resumeCheck } from './lib/actions/resume-check.action';
import { checkStatusChanged } from './lib/triggers/check-status-changed.trigger';

export const watchgooseAuth = PieceAuth.SecretText({
  displayName: 'Project API Key',
  description: `To create a Watchgoose Project API Key:
1. Sign in to [Watchgoose](https://watchgoose.com)
2. Open **Project Settings → API Access**
3. Copy a **Read-Write (\`hcw_...\`)** key (or **Read-Only (\`hcr_...\`)** key for read-only flows)`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${WATCHGOOSE_API_BASE}/checks/`,
        headers: {
          'X-Api-Key': auth,
          Accept: 'application/json',
        },
      });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Invalid Watchgoose API key. Create one under Project Settings -> API Access.',
      };
    }
  },
});

export const watchgoose = createPiece({
  displayName: 'Watchgoose',
  description:
    'Monitor cron jobs, scheduled AI agents, database backups, and dead man\'s switch heartbeats.',
  auth: watchgooseAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://watchgoose.com/static/img/watchgoose-icon-512.png',
  categories: [PieceCategory.DEVELOPER_TOOLS],
  authors: ['bartekrutkowski'],
  actions: [
    listChecks,
    getCheck,
    createCheck,
    sendPing,
    pauseCheck,
    resumeCheck,
    createCustomApiCallAction({
      baseUrl: () => WATCHGOOSE_API_BASE,
      auth: watchgooseAuth,
      authMapping: async (auth) => ({
        'X-Api-Key': auth.secret_text,
      }),
    }),
  ],
  triggers: [checkStatusChanged],
});
