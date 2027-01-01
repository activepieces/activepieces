import { PieceAuth } from '@activepieces/pieces-framework';
import { sarjApi } from './common/client';

export const sarjAuth = PieceAuth.CustomAuth({
  description: 'Create an API key in your Sarj AI dashboard with Calls Reads access. Use a separate receiver secret if you want to receive Call Ended events.',
  required: true,
  props: {
    apiKey: PieceAuth.SecretText({
      displayName: 'Platform API key',
      description: 'A Sarj Platform API key with calls:read.',
      required: true,
    }),
    webhookSecret: PieceAuth.SecretText({
      displayName: 'Webhook receiver secret',
      description: 'A separate secret that Sarj Webhooks v2 sends to your Activepieces flow. Required for Call Ended.',
      required: false,
    }),
  },
  async validate({ auth }) {
    const apiKey = auth.apiKey.trim();
    if (!apiKey) {
      return { valid: false, error: 'Enter a Sarj Platform API key.' };
    }

    try {
      await sarjApi.checkReadAccess(apiKey);
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Could not read calls. Check your Sarj Platform API key and its Calls Reads access.',
      };
    }
  },
});
