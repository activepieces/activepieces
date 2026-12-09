import {
  createCustomApiCallAction,
  HttpMethod,
} from '@activepieces/pieces-common';
import {
  createPiece,
  PieceAuth,
  PieceCategory,
} from '@activepieces/pieces-framework';
import { makeQuickCall } from './lib/actions/make-quick-call';
import { getQuest } from './lib/actions/get-quest';
import { approveQuest } from './lib/actions/approve-quest';
import { questUpdated } from './lib/triggers/quest-updated';
import { SIDEQUEST_BASE_URL, sideQuestRequest } from './lib/common';

export const sideQuestAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    'Get your free API key at https://sidequestpays.com, then add balance. Calls are paid from it.',
  required: true,
  validate: async ({ auth }) => {
    try {
      await sideQuestRequest({
        apiKey: auth,
        method: HttpMethod.GET,
        path: '/v1/balance',
      });
      return { valid: true };
    } catch {
      return { valid: false, error: 'Invalid API key.' };
    }
  },
});

export const sidequest = createPiece({
  displayName: 'SideQuest',
  description:
    'A real person calls a business for you and writes down what they said. $1 a call.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/sidequest.png',
  categories: [PieceCategory.COMMUNICATION, PieceCategory.PRODUCTIVITY],
  auth: sideQuestAuth,
  authors: ['sidequestpays'],
  actions: [
    makeQuickCall,
    getQuest,
    approveQuest,
    createCustomApiCallAction({
      baseUrl: () => SIDEQUEST_BASE_URL,
      auth: sideQuestAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [questUpdated],
});
