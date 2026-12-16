import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi, CreditBalance } from '../common/client';

export const getCreditBalanceAction = createAction({
  auth: billionverifyAuth,
  name: 'get_credit_balance',
  classification: 'READ',
  displayName: 'Get Credit Balance',
  description: 'Get the credit balance of the connected BillionVerify account.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns the current credit balance of the connected BillionVerify account, with credits consumed and added. Use before a large verification to check there are enough credits. Read-only; safe to retry.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return billionverifyApi.send<CreditBalance>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/v1/credits',
    });
  },
});
