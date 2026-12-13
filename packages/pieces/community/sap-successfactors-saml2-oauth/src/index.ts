import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { successFactorsCustomApiCall } from './lib/actions/custom-api-call';
import { getUser } from './lib/actions/get-user';
import { successFactorsAuth } from './lib/auth';

export const sapSuccessFactorsSaml2Oauth = createPiece({
  displayName: 'SAP SuccessFactors SAML2 OAuth',
  description:
    'SAP SuccessFactors OData V2 API, connected with the OAuth 2.0 SAML 2.0 Bearer Assertion grant.',
  logoUrl: 'https://cdn.activepieces.com/pieces/sap-successfactors.png',
  auth: successFactorsAuth,
  minimumSupportedRelease: '0.87.0',
  authors: ['kevinvyang-bit', 'kevinyang-ctrl', 'majewskibartosz', 'OdaiAhmed99'],
  categories: [PieceCategory.HUMAN_RESOURCES],
  actions: [
    getUser,
    successFactorsCustomApiCall,
  ],
  triggers: [],
});
