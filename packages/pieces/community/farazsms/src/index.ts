import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { getBalanceAction } from './lib/actions/get-balance';
import { sendPatternSmsAction } from './lib/actions/send-pattern-sms';
import { sendSmsAction } from './lib/actions/send-sms';
import { farazsmsAuth } from './lib/common/auth';
import { farazsmsClient } from './lib/common/client';

export const farazsms = createPiece({
  displayName: 'Faraz SMS',
  description:
    'Send simple and pattern SMS messages and check account balance with Faraz SMS.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/farazsms.png',
  categories: [PieceCategory.COMMUNICATION],
  auth: farazsmsAuth,
  authors: ['ghaffari273'],
  actions: [
    sendSmsAction,
    sendPatternSmsAction,
    getBalanceAction,
    createCustomApiCallAction({
      baseUrl: () => farazsmsClient.baseUrl,
      auth: farazsmsAuth,
      authMapping: async (auth) => ({
        'Api-Key': auth.props.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
    }),
  ],
  triggers: [],
});
