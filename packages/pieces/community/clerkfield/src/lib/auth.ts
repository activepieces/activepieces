import { PieceAuth } from '@activepieces/pieces-framework';
import { ClerkfieldApiError, clerkfieldApi } from './common/client';

const authDescription = `
1. Sign in to Clerkfield at **https://clerkfield.com/app** (or create an account there).
2. Open your **Profile** and create an API key. It starts with \`cf_live_\` and is shown only once, so copy it right away.
3. Paste the key here.

The key is sent as \`Authorization: Bearer <key>\` to https://clerkfield.com. Saving this connection calls \`GET /v1/account/me\`, which runs no search.`;

async function fetchAccount(apiKey: string) {
  const response = await clerkfieldApi.get<unknown>({ apiKey, path: '/v1/account/me', operation: 'connection check' });
  return response.body;
}

export const clerkfieldAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: authDescription,
  required: true,
  validate: async ({ auth }) => {
    try {
      await fetchAccount(auth);
      return { valid: true };
    } catch (error) {
      if (error instanceof ClerkfieldApiError && error.status === 401) {
        return { valid: false, error: 'Invalid Clerkfield API key. Create a key in your Clerkfield profile at https://clerkfield.com/app#profile and paste it here.' };
      }
      return { valid: false, error: error instanceof Error ? error.message : 'Could not verify the Clerkfield API key.' };
    }
  },
  getConnectionIdentifier: async ({ auth }) => {
    try {
      const account = await fetchAccount(auth);
      const org = clerkfieldApi.isRecord(account) ? account['org'] : undefined;
      return clerkfieldApi.readString({ source: org, key: 'name' });
    } catch {
      return undefined;
    }
  },
});
