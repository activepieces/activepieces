import { AppConnectionType, PieceAuth, Property, tryCatch } from '@activepieces/pieces-framework';

import { confluenceApi } from './common/api';

export const confluenceAuth = PieceAuth.CustomAuth({
  description: 'Create an API token at https://id.atlassian.com/manage-profile/security/api-tokens, then enter it below with your Atlassian account email and your Confluence domain.',
  required: true,
  props: {
    username: Property.ShortText({
      displayName: 'Account Email',
      required: true,
      description: 'The email you sign in to Atlassian with.',
      placeholder: 'you@example.com',
    }),
    password: PieceAuth.SecretText({
      displayName: 'API Token',
      required: true,
      description: 'The token you created in your Atlassian account settings.',
    }),
    confluenceDomain: Property.ShortText({
      displayName: 'Confluence Domain',
      required: true,
      description: 'The domain your Confluence site runs on.',
      placeholder: 'https://your-domain.atlassian.net',
    }),
  },
  validate: async ({ auth }) => {
    const { data, error } = await tryCatch(() =>
      confluenceApi.getCurrentUser({ auth: { type: AppConnectionType.CUSTOM_AUTH, props: auth } }),
    );
    if (error || data?.type !== 'known') {
      return {
        valid: false,
        error: 'Could not connect to Confluence. Check the account email, API token and Confluence domain (e.g. https://your-domain.atlassian.net).',
      };
    }
    return { valid: true };
  },
});
