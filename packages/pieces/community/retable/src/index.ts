import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceAuth } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { retableCreateProjectAction } from './lib/actions/create-project';
import { retableCreateWorkspaceAction } from './lib/actions/create-workspace';
import { retableGetAllProjectsAction } from './lib/actions/get-all-projects';
import { retableGetAllRetablesAction } from './lib/actions/get-all-retables';
import { retableGetAllWorkspacesAction } from './lib/actions/get-all-workspaces';
import { retableCreateRecordAction } from './lib/actions/insert-record';
import { retableCommon } from './lib/common';
const markdown = `
To get your API key:

1. In Retable, click your profile picture (top right) and open **Account Overview**.
2. Open the **API** section and enable the API key.
3. Copy the key. It starts with \`RTBLv1-\`.`;

export const retableAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description: markdown,
  validate: async ({ auth }) => {
    if (auth.startsWith('RTBLv1-')) {
      return {
        valid: true,
      };
    }
    return {
      valid: false,
      error: 'Invalid API Key',
    };
  },
});
export const retable = createPiece({
  displayName: 'Retable',
  description: 'Turn your spreadsheets into smart database apps',

  auth: retableAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/retable.png',
  categories: [PieceCategory.PRODUCTIVITY],
  authors: ["kishanprmr","MoShizzle","abuaboud","Talaljaber"],
  actions: [
    retableCreateRecordAction,
    retableGetAllWorkspacesAction,
    retableGetAllProjectsAction,
    retableGetAllRetablesAction,
    retableCreateWorkspaceAction,
    retableCreateProjectAction,
    createCustomApiCallAction({
      baseUrl: () => retableCommon.baseUrl,
      auth: retableAuth,
      props: {
        url: {
          description: `Full URL, or a path relative to ${retableCommon.baseUrl}`,
          placeholder: '/workspace',
        },
      },
      authMapping: async (auth) => ({
        ApiKey: auth.secret_text,
      }), 
    }),
  ],
  triggers: [],
});
