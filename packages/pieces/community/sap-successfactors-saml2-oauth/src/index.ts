import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { getUser } from './lib/actions/get-user';
import { successFactorsAuth } from './lib/auth';
import { successFactorsHttp } from './lib/common/http';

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
    createCustomApiCallAction({
      auth: successFactorsAuth,
      baseUrl: (auth) =>
        auth
          ? `${successFactorsHttp.normalizeApiServerUrl(auth.props.api_server_url)}${successFactorsHttp.ODATA_V2_PATH}`
          : '',
      authMapping: async (auth, propsValue) => {
        const apiServerUrl = successFactorsHttp.normalizeApiServerUrl(
          auth.props.api_server_url,
        );
        successFactorsHttp.assertCustomApiUrl({
          value: successFactorsHttp.readCustomApiUrl(propsValue['url']),
          apiServerUrl,
        });
        const accessToken = successFactorsHttp.requireNonEmpty({
          value: auth.access_token,
          fieldName: 'Access token',
        });
        return {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        };
      },
    }),
  ],
  triggers: [],
});
