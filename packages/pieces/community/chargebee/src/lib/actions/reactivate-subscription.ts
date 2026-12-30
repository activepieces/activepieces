import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, encodeId } from '../common/client';
import { subscriptionEnvelopeSchema } from '../common/output-schemas';

export const reactivateSubscription = createAction({
  name: 'reactivate_subscription',
  classification: 'WRITE',
  auth: chargebeeAuth,
  displayName: 'Reactivate Subscription',
  description: 'Reactivate a cancelled Chargebee subscription.',
  audience: 'both',
  aiMetadata: {
    description:
      'Reactivate a cancelled Chargebee subscription by ID so billing resumes; Chargebee may raise an invoice and charge the customer immediately. Use only for subscriptions in cancelled status (check with Get Subscription first). Not idempotent: Chargebee rejects a second call because the subscription is no longer cancelled.',
    idempotent: false,
  },
  outputSchema: subscriptionEnvelopeSchema,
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
      method: HttpMethod.POST,
      path: `/subscriptions/${encodeId({ value: context.propsValue.subscription_id, label: 'Subscription ID' })}/reactivate`,
      operation: 'reactivate subscription',
      body: {},
    });
  },
});
