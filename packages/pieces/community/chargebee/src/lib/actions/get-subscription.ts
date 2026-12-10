import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, encodeId } from '../common/client';
import { getSubscriptionSchema } from '../common/output-schemas';

export const getSubscription = createAction({
  name: 'get_subscription',
  classification: 'READ',
  auth: chargebeeAuth,
  displayName: 'Get Subscription',
  description: 'Retrieve a Chargebee subscription by ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetch one Chargebee subscription by its exact subscription ID, together with its customer. Use to check status, current term, next billing date or subscribed item prices. Use List Subscriptions to find an ID from a customer ID. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: getSubscriptionSchema,
  props: {
    subscription_id: Property.ShortText({
      displayName: 'Subscription ID',
      required: true,
    }),
  },
  async run(context) {
    return await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.GET,
      path: `/subscriptions/${encodeId({ value: context.propsValue.subscription_id, label: 'Subscription ID' })}`,
      operation: 'get subscription',
    });
  },
});
