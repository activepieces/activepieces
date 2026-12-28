import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { getCall } from './lib/actions/get-call';
import { sarjAuth } from './lib/auth';
import { callEnded } from './lib/triggers/call-ended';

export const sarjAi = createPiece({
  displayName: 'Sarj AI',
  description: 'Bring Sarj AI call outcomes into your workflows.',
  auth: sarjAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://sarj.ai/apple-touch-icon.png',
  authors: ['nmaswood'],
  categories: [PieceCategory.COMMUNICATION],
  actions: [getCall],
  triggers: [callEnded],
});
