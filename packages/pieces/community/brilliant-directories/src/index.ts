import { createCustomApiCallAction } from '@activepieces/pieces-common';
import {
  createPiece,
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { createNewUser } from './lib/actions/create-new-user';

export const brilliantDirectoriesAuth = PieceAuth.CustomAuth({
  required: true,
  description: `To connect Brilliant Directories:
1. Open your site's [API settings](https://ww2.managemydirectory.com/admin/apiSettings) and generate an API key.
2. Paste the key below.
3. Enter your site's address followed by /api.`,
  props: {
    api_key: PieceAuth.SecretText({
      displayName: 'API Key',
      description: "The API key from your site's API settings.",
      required: true,
    }),
    site_url: Property.ShortText({
      displayName: 'Site URL',
      description: "Your site's address followed by /api.",
      placeholder: 'https://yoursite.com/api',
      required: true,
    }),
  },
});

export const brilliantDirectories = createPiece({
  displayName: 'Brilliant Directories',
  description: 'All-in-one membership software',

  auth: brilliantDirectoriesAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/brilliant-directories.png',
  categories: [],
  authors: ["ShayPunter","dennisrongo","kishanprmr","MoShizzle","abuaboud"],
  actions: [
    createNewUser,
    createCustomApiCallAction({
      baseUrl: (auth) => auth?.props?.site_url || '',
      auth: brilliantDirectoriesAuth,
      props: {
        url: {
          description: "Full URL, or a path relative to your Site URL (ending in /api).",
          placeholder: '/v2/user/get',
        },
      },
      authMapping: async (auth) => ({
        'X-Api-Key': `${auth.props.api_key}`,
      }),
    }),
  ],
  triggers: [],
});
