import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { acknowledgeIncidentAction, resolveIncidentAction } from './lib/actions/acknowledge-resolve-incident';
import { createHeartbeatAction } from './lib/actions/create-heartbeat';
import { createIncidentAction } from './lib/actions/create-incident';
import { createMonitorAction } from './lib/actions/create-monitor';
import { deleteMonitorAction } from './lib/actions/delete-monitor';
import { findHeartbeatsAction } from './lib/actions/find-heartbeats';
import { findIncidentsAction } from './lib/actions/find-incidents';
import { findMonitorsAction } from './lib/actions/find-monitors';
import { getIncidentAction } from './lib/actions/get-incident';
import { getMonitorAction } from './lib/actions/get-monitor';
import { pauseMonitorAction, resumeMonitorAction } from './lib/actions/pause-resume-monitor';
import { updateMonitorAction } from './lib/actions/update-monitor';
import { betterStackAuth } from './lib/auth';
import { betterStackApi } from './lib/common/client';
import { betterStackTriggers } from './lib/triggers/events';

export const betterStack = createPiece({
  displayName: 'Better Stack',
  description: 'Uptime monitoring, heartbeats and incident management.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/better-stack.png',
  categories: [PieceCategory.DEVELOPER_TOOLS],
  auth: betterStackAuth,
  authors: ['joeworkman'],
  actions: [
    createMonitorAction,
    updateMonitorAction,
    pauseMonitorAction,
    resumeMonitorAction,
    getMonitorAction,
    findMonitorsAction,
    deleteMonitorAction,
    createHeartbeatAction,
    findHeartbeatsAction,
    createIncidentAction,
    acknowledgeIncidentAction,
    resolveIncidentAction,
    getIncidentAction,
    findIncidentsAction,
    createCustomApiCallAction({
      baseUrl: () => betterStackApi.BASE_URL,
      auth: betterStackAuth,
      authMapping: async (auth) => ({ Authorization: `Bearer ${auth.secret_text}` }),
    }),
  ],
  triggers: betterStackTriggers,
});
