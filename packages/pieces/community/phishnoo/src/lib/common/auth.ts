import { PieceAuth } from '@activepieces/pieces-framework';

export const phishnooAuth = PieceAuth.SecretText({
  displayName: 'Sandbox API Key',
  description:
    'Your Phishnoo Sandbox Bearer key (request a free test key at https://api.phishnoo.nl/support).',
  required: true,
});
