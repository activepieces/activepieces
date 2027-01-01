import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { flooAuth } from './lib/auth';
import { flooCommon } from './lib/common';
import { flooCreateAppAction } from './lib/actions/create-app';
import { flooGetLogsAction } from './lib/actions/get-logs';
import { flooListAppsAction } from './lib/actions/list-apps';
import { flooListDeploysAction } from './lib/actions/list-deploys';
import { flooListOrgsAction } from './lib/actions/list-orgs';
import { flooPlanDeployAction } from './lib/actions/plan-deploy';
import { flooSetEnvVarAction } from './lib/actions/set-env-var';

export const floo = createPiece({
  displayName: 'Floo',
  description:
    'Build and run production web apps with your agent: hosting, Postgres, auth, scheduled jobs and storage, managed through MCP.',
  auth: flooAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/floo.png',
  categories: [PieceCategory.DEVELOPER_TOOLS],
  authors: ['patrickdonohoe'],
  actions: [
    flooListOrgsAction,
    flooListAppsAction,
    flooCreateAppAction,
    flooPlanDeployAction,
    flooListDeploysAction,
    flooGetLogsAction,
    flooSetEnvVarAction,
    createCustomApiCallAction({
      auth: flooAuth,
      baseUrl: () => flooCommon.baseUrl,
      authMapping: async (auth) => {
        return {
          Authorization: `Bearer ${auth.secret_text}`,
        };
      },
      props: {
        url: {
          description: `Full URL, or a path relative to ${flooCommon.baseUrl}`,
          placeholder: '/mcp',
        },
      },
    }),
  ],
  triggers: [],
});
