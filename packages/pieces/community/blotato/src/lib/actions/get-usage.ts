import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall } from '../common/client';

export const getUsage = createAction({
  auth: blotatoAuth,
  name: 'get_usage',
  classification: 'READ',
  displayName: 'Get Account Usage',
  description:
    'Retrieve connected channel counts, active DM accounts, and monthly contact usage.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns current Blotato workspace usage metrics: connected social accounts, active DM accounts, contacts messaged this month, and monthly contact limit. Idempotent read.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    const response = await blotatoApiCall<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/users/me/usage',
    });

    return response.body;
  },
});
