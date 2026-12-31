import { PieceAuth } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { fliqrConfig } from './common/models';

export const fliqrAuth = PieceAuth.SecretText({
  displayName: 'Fliqr API Access Token',
  required: true,
  description: `To get your Fliqr API access token:
1. Log in to your Fliqr account and go to the Fliqr API Access Token settings.
2. In the **Integrations** section, find **Fliqr API Access Token**.
3. Click **Copy Token**. If you don't have a token yet, click **Generate Token** first.
4. Paste the token here.`,
  validate: async (auth) => {
    try {
      await httpClient.sendRequest<string[]>({
      method: HttpMethod.GET,
      url: `${fliqrConfig.baseUrl}/accounts/me`,
      headers: {
        [fliqrConfig.accessTokenHeaderKey]: auth.auth,
        },
    });
      return {
        valid: true,
      };
    } catch (e) {
      return {
        valid: false,
        error: 'Could not connect to Fliqr. Check that you pasted the full API access token.',
      };
    }
  },
});
