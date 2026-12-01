import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { stringWebAccessClient, StringWebAccessError } from './common/client';

export const stringWebAccessAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `
1. Sign in or create an account at [portal.usestring.ai](https://portal.usestring.ai/sign-up).
2. Open [API Keys](https://portal.usestring.ai/api-keys) and select **Generate key**.
3. Copy the key and paste it here. It is shown only once.
`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await stringWebAccessClient.request({
        apiKey: auth,
        method: HttpMethod.GET,
        path: '/sitemap',
        queryParams: { limit: '1' },
        operation: 'key check',
      });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: validationMessage({ error }) };
    }
  },
});

function validationMessage({ error }: { error: unknown }): string {
  if (error instanceof StringWebAccessError && error.status === 401) {
    return 'String Web Access did not accept this API key. Copy an active key from https://portal.usestring.ai/api-keys.';
  }
  return error instanceof Error ? error.message : String(error);
}
