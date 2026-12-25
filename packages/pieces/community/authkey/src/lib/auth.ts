import { PieceAuth } from '@activepieces/pieces-framework';
import { authkeyClient, AUTHKEY_BALANCE_URL } from './common/client';

export const authkeyAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `
To connect your Authkey account:

1. Log in to the [Authkey console](https://console.authkey.io/login).
2. Open **My Account > Profile**.
3. Copy your **Authkey** and paste it here.

Keep this key private. Anyone with it can send messages from your account.
`,
  required: true,
  validate: async ({ auth }) => {
    if (!auth.trim()) {
      return { valid: false, error: INVALID_KEY_MESSAGE };
    }
    try {
      const response = await authkeyClient.get({
        apiKey: auth,
        url: AUTHKEY_BALANCE_URL,
        query: {},
      });
      return looksRejected({ response }) ? { valid: false, error: INVALID_KEY_MESSAGE } : { valid: true };
    } catch {
      return { valid: false, error: INVALID_KEY_MESSAGE };
    }
  },
});

function looksRejected({ response }: { response: unknown }): boolean {
  if (typeof response === 'object' && response !== null && 'success' in response && response.success === false) {
    return true;
  }
  const text = JSON.stringify(response ?? '').toLowerCase();
  return text.includes('invalid') || text.includes('unauthori');
}

const INVALID_KEY_MESSAGE = 'Invalid API key. Copy it again from My Account > Profile.';
