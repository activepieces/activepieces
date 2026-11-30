import { createPiece, PieceAuth } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { verdoAuth } from './lib/auth';
import { createDecision } from './lib/actions/create-decision';
import { getDecision } from './lib/actions/get-decision';
import { searchDecisions } from './lib/actions/search-decisions';
import { cancelDecision } from './lib/actions/cancel-decision';
import { searchPrecedent } from './lib/actions/search-precedent';
import { decisionSettled } from './lib/triggers/decision-settled';
import { decisionEscalated } from './lib/triggers/decision-escalated';
import { decisionRejected } from './lib/triggers/decision-rejected';
import { decisionCancelled } from './lib/triggers/decision-cancelled';

export const verdo = createPiece({
  displayName: 'Verdo',
  auth: verdoAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://verdo.ink/verdo-logo-square.png',
  authors: ['alexkouam'],
  description:
    'Structured team decisions in Slack and beyond. Create a decision, let your team vote, and get a recorded outcome — with routing, approvals and precedent search.',
  actions: [
    createDecision,
    getDecision,
    searchDecisions,
    cancelDecision,
    searchPrecedent,
    createCustomApiCallAction({
      baseUrl: () => 'https://verdo.ink/api',
      auth: verdoAuth,
      authMapping: async (auth) => ({
        'X-Api-Key': auth as string,
      }),
    }),
  ],
  triggers: [
    decisionSettled,
    decisionEscalated,
    decisionRejected,
    decisionCancelled,
  ],
});
