import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { paymentLinkListOutputSchema } from '../../../output-schemas';
export const stripeListPaymentLinks = createAction({
  name: 'list_payment_links',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'List Payment Links (Agent)',
  description: 'List Stripe payment links.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Pages through payment links, optionally filtered by active state. Use to enumerate links or resolve a payment link ID; use Get Payment Link when you have the plink_ ID. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    active: Property.StaticDropdown({
      displayName: 'Active',
      required: false,
      options: {
        options: [
          { label: 'Active only', value: 'true' },
          { label: 'Inactive only', value: 'false' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number to return (1-100, default 10).',
      required: false,
    }),
  },
  outputSchema: paymentLinkListOutputSchema,
  async run(context) {
    const { active, limit } = context.propsValue;

    const queryParams: QueryParams = {};
    if (active) queryParams['active'] = active;
    if (limit) queryParams['limit'] = limit.toString();

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/payment_links',
      query: queryParams,
    });

    return response;
  },
});
