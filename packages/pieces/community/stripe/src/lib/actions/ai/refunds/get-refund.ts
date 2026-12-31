import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { refundOutputSchema } from '../../../output-schemas';
export const stripeGetRefund = createAction({
  name: 'get_refund',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Refund (Agent)',
  description: 'Retrieve a Stripe refund by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single Stripe refund by its refund ID (e.g., re_...) to check its status and amount. Use List Refunds to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    refund_id: Property.ShortText({
      displayName: 'Refund ID',
      description:
        'The Stripe refund ID (e.g., re_...). Obtain it from List Refunds.',
      required: true,
    }),
  },
  outputSchema: refundOutputSchema,
  async run(context) {
    const { refund_id } = context.propsValue;

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/refunds/${refund_id}`,
    });

    return response;
  },
});
