import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { supacrmAuth } from './lib/common/auth';
import { supacrmClient } from './lib/common/client';
import { findPerson } from './lib/actions/find-person';
import { logLine } from './lib/actions/log-line';
import { whoNeedsMe } from './lib/actions/who-needs-me';

export { supacrmAuth };

export const supacrm = createPiece({
  displayName: 'supacrm',
  description: 'The open-source CRM your AI assistant reads and writes. Log what happened with a person and see who needs you today.',
  logoUrl: 'https://cdn.activepieces.com/pieces/supacrm.png',
  minimumSupportedRelease: '0.88.2',
  categories: [PieceCategory.SALES_AND_CRM],
  auth: supacrmAuth,
  authors: ['alexandre-sarfati'],
  actions: [
    logLine,
    findPerson,
    whoNeedsMe,
    createCustomApiCallAction({
      auth: supacrmAuth,
      baseUrl: (auth) => (auth ? supacrmClient.baseUrl({ value: auth.props.base_url }) : ''),
      authMapping: async (auth) => supacrmClient.authHeaders({ apiKey: auth.props.api_key }),
      props: {
        url: {
          description: 'Full URL, or a path relative to your supacrm address.',
          placeholder: '/mcp',
        },
      },
    }),
  ],
  triggers: [],
});
