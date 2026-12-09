import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { leadboxerApi } from './common/client';

export const leadboxerAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description:
    'No key yet? [Get a free key](https://signup.leadboxer.com) with free credits. Existing users find their key in the LeadBoxer app under [Integrations > API key](https://app.leadboxer.com/integrations-connectors/data/api-key).',
  validate: async ({ auth }) => {
    try {
      await leadboxerApi.request({ apiKey: auth, method: HttpMethod.GET, path: '/management/credits' });
      return { valid: true };
    } catch (error) {
      if (error instanceof HttpError && error.response.status === 401) {
        return { valid: false, error: 'Invalid API key. Copy the full key from Integrations > API key in the LeadBoxer app.' };
      }
      return { valid: false, error: 'Could not reach LeadBoxer to check the key. Try again later.' };
    }
  },
});
