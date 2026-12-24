import { createAction } from '@activepieces/pieces-framework';
import { farazsmsAuth } from '../common/auth';
import { farazsmsClient } from '../common/client';

export const getBalanceAction = createAction({
  auth: farazsmsAuth,
  name: 'get_balance',
  classification: 'READ',
  displayName: 'Get Account Balance',
  description: 'Retrieve the remaining Faraz SMS account balance.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetch the current Faraz SMS account balance amount and remaining SMS count. Use this to check credit before sending messages. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return farazsmsClient.getBalance({
      apiKey: context.auth.props.apiKey,
    });
  },
});
