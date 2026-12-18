import {
  PieceAuth,
  createPiece,
  Property,
} from '@activepieces/pieces-framework';
import { getVendor } from './lib/actions/get-vendor';
import { getCustomer } from './lib/actions/get-customer';
import { runSuiteQL } from './lib/actions/run-suiteql';
import { executeDataset } from './lib/actions/execute-dataset';
import { netsuiteCustomApiCall } from './lib/actions/custom-api-call';
import { PieceCategory } from '@activepieces/pieces-framework';

export const netsuiteAuth = PieceAuth.CustomAuth({
  required: true,
  description: [
    'Connect with NetSuite token-based authentication.',
    '',
    '1. In NetSuite, go to **Setup > Company > Enable Features > SuiteCloud** and turn on **REST Web Services** and **Token-Based Authentication**.',
    '2. Go to **Setup > Integration > Manage Integrations > New**, tick **Token-Based Authentication**, save, and copy the **Consumer Key** and **Consumer Secret**.',
    '3. Go to **Setup > Users/Roles > Access Tokens > New**, pick that integration, a user and a role, save, and copy the **Token ID** and **Token Secret**. The role needs the **Log in using Access Tokens** and **REST Web Services** permissions, and **SuiteAnalytics Workbook** to run datasets.',
    '4. Your **Account ID** is under **Setup > Company > Company Information**.',
  ].join('\n'),
  props: {
    accountId: Property.ShortText({
      displayName: 'Account ID',
      required: true,
      description:
        'Under Setup > Company > Company Information, e.g. 1234567_SB1 for a sandbox.',
      placeholder: '1234567',
    }),
    consumerKey: Property.ShortText({
      displayName: 'Consumer Key',
      required: true,
      description: 'Shown once, when you save the integration record.',
    }),
    consumerSecret: PieceAuth.SecretText({
      displayName: 'Consumer Secret',
      required: true,
      description: 'Shown once, when you save the integration record.',
    }),
    tokenId: Property.ShortText({
      displayName: 'Token ID',
      required: true,
      description: 'Shown once, when you save the access token.',
    }),
    tokenSecret: PieceAuth.SecretText({
      displayName: 'Token Secret',
      required: true,
      description: 'Shown once, when you save the access token.',
    }),
  },
});

export const netsuite = createPiece({
  displayName: 'NetSuite',
  logoUrl: 'https://cdn.activepieces.com/pieces/netsuite.png',
  minimumSupportedRelease: '0.88.2',
  categories: [PieceCategory.ACCOUNTING],
  auth: netsuiteAuth,
  authors: ['geekyme', 'danielpoonwj', 'Talaljaber'],
  actions: [
    getVendor,
    getCustomer,
    runSuiteQL,
    executeDataset,
    netsuiteCustomApiCall,
  ],
  triggers: [],
});
