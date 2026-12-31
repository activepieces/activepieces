import { stripeClient } from '../../../common/client';
import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { balanceOutputSchema } from '../../../output-schemas';
export const stripeRetrieveBalance = createAction({
  name: 'retrieve_balance',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Retrieve Balance (Agent)',
  description: 'Get the current Stripe account balance.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches the current Stripe account balance, broken down into available and pending funds by currency. Use to check how much can be paid out. Read-only and idempotent; takes no parameters.',
    idempotent: true,
  },
  props: {},
  outputSchema: balanceOutputSchema,
  async run(context) {
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/balance',
    });
    return response;
  },
});
