import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { vapiAuth } from './lib/auth';
import { vapiCustomApiCall } from './lib/actions/custom-api-call';
import { createCall } from './lib/actions/create-call';
import { getCall } from './lib/actions/get-call';
import { updateAssistant } from './lib/actions/update-assistant';

export const vapi = createPiece({
  displayName: 'Vapi',
  description:
    'AI voice agent platform. Create outbound calls, manage assistants, and retrieve call details.',
  auth: vapiAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/vapi.png',
  categories: [PieceCategory.COMMUNICATION],
  authors: ['Harmatta', 'Talaljaber'],
  actions: [
    createCall,
    getCall,
    updateAssistant,
    vapiCustomApiCall,
  ],
  triggers: [],
});
