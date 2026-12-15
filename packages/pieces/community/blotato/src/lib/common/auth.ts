import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { BLOTATO_API_BASE_URL } from './client';

const authDescription = `
To get your Blotato API key:
1. Sign in to your [Blotato dashboard](https://my.blotato.com/settings/api).
2. Open **Settings → API** and copy your API key.
`;

export const blotatoAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: authDescription,
  required: true,
  validate: async ({ auth }) => {
    const apiKey = auth?.trim();
    if (!apiKey) {
      return {
        valid: false,
        error: 'Enter your Blotato API key.',
      };
    }
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${BLOTATO_API_BASE_URL}/users/me/accounts`,
        headers: {
          'blotato-api-key': apiKey,
        },
      });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Invalid Blotato API key. Check your key in Blotato Settings → API.',
      };
    }
  },
});

export type BlotatoAuthValue = { secret_text: string } | string;
