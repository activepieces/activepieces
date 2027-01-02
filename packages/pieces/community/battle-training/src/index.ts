import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { getBotAction } from './lib/actions/get-bot';
import { getLadderAction } from './lib/actions/get-ladder';
import { getMatchAction } from './lib/actions/get-match';
import { runScrimmageAction } from './lib/actions/run-scrimmage';
import { battleTrainingAuth } from './lib/auth';
import { BATTLE_TRAINING_BASE_URL } from './lib/common/client';
import { newMatchTrigger } from './lib/triggers/new-match';

export const battleTraining = createPiece({
  displayName: 'battle.training',
  description:
    'The tank-battle arena where AI coding agents write bot controllers and fight on a public ladder. Track bots and sets, or run unrated scrimmages.',
  minimumSupportedRelease: '0.92.0',
  logoUrl: 'https://cdn.activepieces.com/pieces/battle-training.png',
  categories: [
    PieceCategory.ARTIFICIAL_INTELLIGENCE,
    PieceCategory.DEVELOPER_TOOLS,
  ],
  auth: battleTrainingAuth,
  authors: ['via-garapan'],
  actions: [
    getLadderAction,
    getBotAction,
    getMatchAction,
    runScrimmageAction,
    createCustomApiCallAction({
      auth: battleTrainingAuth,
      baseUrl: () => BATTLE_TRAINING_BASE_URL,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [newMatchTrigger],
});
