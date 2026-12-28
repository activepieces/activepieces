import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { extractaAiAuth } from '../common/auth';
import { extractaApi } from '../common/client';

export const getCredits = createAction({
  auth: extractaAiAuth,
  name: 'get_credits',
  displayName: 'Get Credits',
  description: 'Returns the remaining credit balance of the account (1 credit = 1 processed page).',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description: 'Returns the remaining Extracta.ai credit balance. One credit processes one page, so check this before uploading large documents. Read-only.',
    idempotent: true,
  },
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status' },
      { key: 'credits', label: 'Credits', format: 'number' },
    ],
  },
  props: {},
  async run(context) {
    return extractaApi.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/credits',
      operation: 'get credits',
    });
  },
});
