import { PieceAuth } from '@activepieces/pieces-framework';
import { sendpulseApiCall } from './client';
import { HttpMethod } from '@activepieces/pieces-common';

export const sendpulseAuth = PieceAuth.CustomAuth({
  description:
    'To get your API credentials:\n1. Log in to SendPulse.\n2. Go to **Settings > API**.\n3. Under **Client credentials**, copy the ID and the Secret.',
  props: {
    clientId: PieceAuth.SecretText({
      displayName: 'Client ID',
      description: 'The ID under Settings > API > Client credentials.',
      required: true,
    }),
    clientSecret: PieceAuth.SecretText({
      displayName: 'Client Secret',
      description: 'The Secret shown next to the ID.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      await sendpulseApiCall({
        method: HttpMethod.GET,
        resourceUri: '/addressbooks',
        auth,
      });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Invalid Client ID or Client Secret',
      };
    }
  },
  required: true,
});
