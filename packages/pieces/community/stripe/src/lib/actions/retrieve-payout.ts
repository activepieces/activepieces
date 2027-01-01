import { stripeProps } from '../common/props';
import { stripeClient } from '../common/client';
import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../auth';

import { payoutOutputSchema } from '../output-schemas';
export const stripeRetrievePayout = createAction({
  name: 'retrieve_payout',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Retrieve Payout',
  description: "Get a payout's amount, status and arrival date.",
  audience: 'human',
  aiMetadata: {
    description:
      "Fetches the full details of a single Stripe payout (funds sent to your bank account) by its payout ID (e.g., po_...). Use to check a payout's status, amount, or arrival date. Read-only and idempotent.",
    idempotent: true,
  },
  props: {
    payout_id: stripeProps.payout({ required: true }),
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
