import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { payoutOutputSchema } from '../../../output-schemas';
export const stripeGetPayout = createAction({
  name: 'get_payout',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Payout (Agent)',
  description: 'Retrieve a Stripe payout by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      "Fetches a single Stripe payout (funds sent to your bank account) by its payout ID (e.g., po_...). Use to check a payout's status, amount, or arrival date; use List Payouts to discover IDs. Read-only and idempotent.",
    idempotent: true,
  },
  props: {
    payout_id: Property.ShortText({
      displayName: 'Payout ID',
      description:
        'The Stripe payout ID (e.g., po_...). Obtain it from List Payouts.',
      required: true,
    }),
  },
  outputSchema: payoutOutputSchema,
  async run(context) {
    const { payout_id } = context.propsValue;

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/payouts/${payout_id}`,
    });

    return response;
  },
});
