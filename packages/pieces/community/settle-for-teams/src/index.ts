import { createPiece } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { settleTeamsAuth } from './lib/auth';
import { requestSignOff } from './lib/actions/request-sign-off';
import { getDecision } from './lib/actions/get-decision';
import { searchDecisions } from './lib/actions/search-decisions';
import { decisionSettled } from './lib/triggers/decision-settled';
import { decisionEscalated } from './lib/triggers/decision-escalated';

export const settleForTeams = createPiece({
  displayName: 'Settle for Teams',
  auth: settleTeamsAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://settle.ink/settle-logo-square.png',
  authors: ['alexkouam'],
  description:
    'External sign-off and client approvals. Send a vote link by email, let stakeholders sign off, and get the recorded outcome back — with routing rules and approver workflows.',
  actions: [
    requestSignOff,
    getDecision,
    searchDecisions,
    createCustomApiCallAction({
      baseUrl: () => 'https://settle.ink/api',
      auth: settleTeamsAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth as string}`,
      }),
    }),
  ],
  triggers: [decisionSettled, decisionEscalated],
});
