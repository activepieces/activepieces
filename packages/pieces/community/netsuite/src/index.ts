import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { netsuiteAuth } from './lib/auth';
import { getVendor } from './lib/actions/get-vendor';
import { getCustomer } from './lib/actions/get-customer';
import { runSuiteQL } from './lib/actions/run-suiteql';
import { executeDataset } from './lib/actions/execute-dataset';
import { netsuiteCustomApiCall } from './lib/actions/custom-api-call';

export { netsuiteAuth };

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
