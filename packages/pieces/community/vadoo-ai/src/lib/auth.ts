import { PieceAuth } from '@activepieces/pieces-framework';

export const vadooAiAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description:
    'To get your API key:\n\n1. Open your [Vadoo profile](https://ai.vadoo.tv/profile).\n2. Click **Generate API Key**.\n3. Copy the key and paste it here.',
});
