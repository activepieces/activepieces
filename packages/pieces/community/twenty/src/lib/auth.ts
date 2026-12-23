import { AppConnectionType, PieceAuth, Property, tryCatch } from '@activepieces/pieces-framework';
import { twentyApi } from './common/api';

export const twentyAuth = PieceAuth.CustomAuth({
  description:
    'Connect to your Twenty CRM instance.\n\n' +
    '1. Log in to your Twenty workspace.\n' +
    '2. Go to **Settings** → **Developers** (**APIs & Webhooks** in older versions).\n' +
    '3. Click **Create API key**, give it a name (e.g. "Activepieces"), and copy the key. Twenty shows it only once.',
  required: true,
  props: {
    base_url: Property.ShortText({
      displayName: 'Instance URL',
      description: 'https://api.twenty.com on Twenty Cloud, or your own Twenty address.',
      placeholder: 'https://api.twenty.com',
      required: true,
    }),
    api_key: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'Created in your Twenty settings, and shown only once.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    const { error } = await tryCatch(() =>
      twentyApi.checkConnection({ auth: { type: AppConnectionType.CUSTOM_AUTH, props: auth } }),
    );
    if (error) {
      return {
        valid: false,
        error:
          'Could not connect to Twenty. Please verify your Instance URL and API Key.',
      };
    }
    return { valid: true };
  },
});
