import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { disputeOutputSchema } from '../../../output-schemas';
export const stripeGetDispute = createAction({
  name: 'get_dispute',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Dispute (Agent)',
  description: 'Retrieve a dispute by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single Stripe dispute (chargeback) by its ID (e.g., dp_...), including its status, reason, and evidence due date. Use List Disputes to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    dispute_id: Property.ShortText({
      displayName: 'Dispute ID',
      description:
        'The dispute ID (e.g., dp_...). Obtain it from List Disputes.',
      required: true,
    }),
  },
  outputSchema: disputeOutputSchema,
  async run(context) {
    const { dispute_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/disputes/${dispute_id}`,
    });
    return response;
  },
});
