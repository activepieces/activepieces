import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { leadboxerAuth } from '../auth';
import { leadboxerApi } from '../common/client';

export const getCreditBalanceAction = createAction({
  auth: leadboxerAuth,
  name: 'get_credit_balance',
  displayName: 'Get Credit Balance',
  description: 'Get the credits left on your LeadBoxer account. Free.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Return the credit grants of the LeadBoxer account with credits granted, used and available, and when they expire. Use before running many lookups. Read-only and free.',
    idempotent: true,
  },
  props: {},
  async run({ auth }) {
    return leadboxerApi.request<Record<string, unknown>>({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/management/credits',
    });
  },
});
