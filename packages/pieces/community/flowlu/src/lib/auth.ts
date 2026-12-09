import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { FlowluApiError, FlowluClient } from './common/client';

export const flowluAuth = PieceAuth.CustomAuth({
  required: true,
  description: `
1. In Flowlu, open **Portal Settings → API Settings**.
2. Create an API key with the scopes you need.
3. Paste the key in **API Key**.
4. In **Domain**, enter your portal name: for https://example.flowlu.com it is **example**.
`,
  props: {
    domain: Property.ShortText({
      displayName: 'Domain',
      description:
        'Your portal name, such as example for example.flowlu.com.',
      placeholder: 'example',
      required: true,
    }),
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'From Portal Settings → API Settings in Flowlu.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      const client = new FlowluClient(auth.domain, auth.apiKey);
      await client.request({
        method: HttpMethod.GET,
        path: '/core/user/list',
        query: { limit: 1 },
      });
      return { valid: true };
    } catch (error) {
      if (error instanceof FlowluApiError) {
        if (
          error.status === undefined ||
          error.errorCode === 11 ||
          error.status === 401 ||
          error.status === 403
        ) {
          return { valid: false, error: error.message };
        }
        if (error.status === 200) {
          return { valid: true };
        }
        return { valid: false, error: error.message };
      }
      return {
        valid: false,
        error:
          'Could not reach Flowlu. Check that the Domain is your portal name, for example "example".',
      };
    }
  },
});
