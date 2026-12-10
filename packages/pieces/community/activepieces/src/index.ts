import { createPiece } from '@activepieces/pieces-framework';
import { createProject } from './lib/actions/create-project';
import { listProject } from './lib/actions/list-project';
import { updateProject } from './lib/actions/update-project';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { activePieceAuth } from './lib/auth';

export const activepieces = createPiece({
  displayName: 'Activepieces Platform',
  description: 'Open source no-code business automation',
  auth: activePieceAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/activepieces.png',
  authors: ['doskyft', 'abuaboud', 'AdamSelene', 'Talaljaber'],
  actions: [
    createProject,
    updateProject,
    listProject,
    createCustomApiCallAction({
      baseUrl: (auth) => {
        return `${auth?.props.baseApiUrl}`;
      },
      auth: activePieceAuth,
      props: {
        url: {
          description:
            "Full URL, or a path relative to your connection's Base URL.",
          placeholder: '/projects',
        },
      },
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.props.apiKey}`,
      }),
    }),
  ],
  triggers: [],
});
