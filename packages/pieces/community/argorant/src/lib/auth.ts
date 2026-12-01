import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantRequest, ArgorantApiError } from './common/client';

const markdownDescription = `
To get your API key:
1. Sign in at [app.argorant.com](https://app.argorant.com)
2. Open **Profile → API**
3. Create a key and copy it (it starts with \`ag_live_\`)

Triggers use Argorant webhooks, which need the Pro plan or higher.
`;

export const argorantAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: markdownDescription,
  required: true,
  validate: async ({ auth }) => {
    try {
      await argorantRequest({ apiKey: auth, method: HttpMethod.GET, path: '/me' });
      return { valid: true };
    } catch (error: unknown) {
      if (
        error instanceof ArgorantApiError &&
        (error.statusCode === 401 || error.statusCode === 403)
      ) {
        return { valid: false, error: 'Invalid API key. Create a new one in Argorant under Profile → API.' };
      }
      return { valid: false, error: 'Could not reach Argorant to check the API key. Please try again.' };
    }
  },
});
