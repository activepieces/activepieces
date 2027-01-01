import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { requestToken } from './common';

const authGuide = `
To connect Automatum:

1. In Automatum, go to **Settings > Integrations > API Access**.
2. Create an OAuth application and copy its **Client ID** and **Client Secret**.

The connection exchanges them for a one-hour access token and renews it automatically.
`;

export const automatumAuth = PieceAuth.CustomAuth({
  required: true,
  description: authGuide,
  props: {
    clientId: Property.ShortText({
      displayName: 'Client ID',
      required: true,
    }),
    clientSecret: PieceAuth.SecretText({
      displayName: 'Client Secret',
      required: true,
    }),
    apiUrl: Property.ShortText({
      displayName: 'API URL',
      description: 'Leave the default unless Automatum support gives you another URL.',
      required: false,
      defaultValue: 'https://api.automatum.io',
    }),
  },
  // The platform caches this token across workers and passes it to steps as `access_token`.
  refresh: {
    generate: async ({ auth }) => requestToken(auth),
    defaultExpiresIn: 3600,
  },
  validate: async ({ auth }) => {
    try {
      await requestToken(auth);
      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
});
