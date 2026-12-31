import { HttpMethod, is_chromium_installed } from '@activepieces/pieces-common';
import {
  AppConnectionType,
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';

import { queryMetabaseApi } from './common';

const baseProps = {
  baseUrl: Property.ShortText({
    displayName: 'Metabase URL',
    description: "Without /api, as in your browser's address bar.",
    placeholder: 'https://metabase.example.com',
    required: true,
  }),
  apiKey: PieceAuth.SecretText({
    displayName: 'API Key',
    description: 'Create one in Admin settings → Authentication → API keys.',
    required: true,
  }),
};

const authProps = is_chromium_installed()
  ? {
      ...baseProps,
      embeddingKey: PieceAuth.SecretText({
        displayName: 'Embedding Key',
        description:
          'Needed only for Get Question Graph. Find it under Admin settings → Embedding.',
        required: false,
      }),
    }
  : baseProps;

export const metabaseAuth = PieceAuth.CustomAuth({
  description: `Connect with a Metabase API key.

1. In Metabase, open **Admin settings → Authentication → API keys**.
2. Click **Create API key**, pick a group and copy the key.
3. Paste it below with your Metabase URL.`,
  required: true,
  props: authProps,

  validate: async ({ auth }) => {
    try {
      await queryMetabaseApi(
        {
          endpoint: 'login-history/current',
          method: HttpMethod.GET,
        },
        {
          type: AppConnectionType.CUSTOM_AUTH,
          props: auth,
        }
      );
      return {
        valid: true,
      };
    } catch (e) {
      return {
        valid: false,
        error: 'Invalid API Key or base URL',
      };
    }
  },
});
