import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { SupacrmError, supacrmClient } from './client';

export const supacrmAuth = PieceAuth.CustomAuth({
  description:
    '1. Open supacrm and go to **Settings** → **Your personal keys**.\n2. Create a key (it starts with `bk_` and is shown once) and paste it below.\n3. Self-hosting supacrm? Put the address of your own app in Server URL. Leave it empty for supacrm.ai.',
  required: true,
  props: {
    api_key: PieceAuth.SecretText({
      displayName: 'Personal Key',
      description: 'A personal key from Settings → Your personal keys. Everything written is signed with your name.',
      required: true,
    }),
    base_url: Property.ShortText({
      displayName: 'Server URL',
      description: `Only for a self-hosted supacrm: the address of your app, e.g. https://crm.example.com. Defaults to ${supacrmClient.DEFAULT_BASE_URL}.`,
      required: false,
    }),
  },
  validate: async ({ auth }) => {
    try {
      await supacrmClient.listTools({ apiKey: auth.api_key, baseUrl: auth.base_url });
      return { valid: true };
    } catch (error) {
      if (error instanceof SupacrmError && (error.status === 401 || error.status === 403)) {
        return { valid: false, error: error.message };
      }
      return {
        valid: false,
        error:
          error instanceof SupacrmError
            ? error.message
            : 'Could not reach supacrm to check the key. Check the Server URL and try again.',
      };
    }
  },
});
