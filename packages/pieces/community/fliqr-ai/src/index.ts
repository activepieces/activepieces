import { PieceCategory, createPiece } from '@activepieces/pieces-framework';
import { getFliqrAccountDetails } from './lib/actions/get-account-details';
import { fliqrCustomApiCall } from './lib/actions/custom-api-call';
import { getFliqrAccountFlows } from './lib/actions/get-account-flows';
import { fliqrAuth } from './lib/auth';

export const fliqrAi = createPiece({
  displayName: 'Fliqr AI',
  description:
    'Omnichannel AI chatbot enhancing customer interactions across WhatsApp, Facebook, Instagram, Telegram, and 6 other platforms.',

  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/fliqr-ai.png',
  authors: ['drona2938', 'Talaljaber'],
  categories: [PieceCategory.COMMUNICATION,PieceCategory.CUSTOMER_SUPPORT,PieceCategory.MARKETING],
  auth: fliqrAuth,
  actions: [ getFliqrAccountDetails, 
    getFliqrAccountFlows,
    fliqrCustomApiCall,
  ],
  triggers: [],
});
