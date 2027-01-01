import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { nexapilotAuth } from '../auth';
import { nexapilotRequest } from '../common/client';

export const listPaymentPromisesAction = createAction({
  auth: nexapilotAuth,
  name: 'nexapilot_list_payment_promises',
  displayName: 'List Payment Promises',
  description:
    'Retrieve customer payment commitments including promised dates, amounts, and pending/fulfilled/broken status.',
  props: {
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of records (1–1000).',
      required: false,
      defaultValue: 100,
    }),
  },
  async run(context) {
    const { limit } = context.propsValue;
    const queryParams: Record<string, string> = {};
    if (limit) queryParams['limit'] = String(Math.max(1, Math.min(1000, Math.trunc(limit))));
    return nexapilotRequest({
      apiKey: context.auth,
      method: HttpMethod.GET,
      path: '/v1/promises',
      queryParams,
    });
  },
});
