import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, encodeId, optionalTrimmed } from '../common/client';
import { subscriptionEnvelopeSchema } from '../common/output-schemas';
import { requireWhenOption, toUnixSeconds } from '../common/time-extra';

export const resumeSubscription = createAction({
  name: 'resume_subscription',
  classification: 'WRITE',
  auth: chargebeeAuth,
  displayName: 'Resume Subscription',
  description: 'Resume a paused Chargebee subscription now or on a specific date.',
  audience: 'both',
  aiMetadata: {
    description:
      'Resume a paused Chargebee subscription immediately or on a specific date so billing restarts; Chargebee may raise an invoice and charge the customer. Use only for subscriptions in paused status or with a scheduled pause (check with Get Subscription first). Not idempotent: Chargebee rejects resuming a subscription that is not paused.',
    idempotent: false,
  },
  outputSchema: subscriptionEnvelopeSchema,
  props: {
    subscription_id: Property.ShortText({
      displayName: 'Subscription ID',
      required: true,
    }),
    resume_option: Property.StaticDropdown({
      displayName: 'When to Resume',
      required: true,
      defaultValue: 'immediately',
      options: {
        options: [
          { label: 'Immediately', value: 'immediately' },
          { label: 'On a Specific Date', value: 'specific_date' },
        ],
      },
    }),
    resume_date: Property.ShortText({
      displayName: 'Resume Date',
      description: 'Required when When to Resume is "On a Specific Date". Enter an ISO date such as 2026-12-01T00:00:00Z, or a Unix timestamp in milliseconds.',
      required: false,
    }),
  },
  async run(context) {
    const { subscription_id, resume_option, resume_date } = context.propsValue;
    const option = optionalTrimmed(resume_option) ?? 'immediately';
    const body: Record<string, unknown> = { resume_option: option };
    if (option === 'specific_date') {
      body['resume_date'] = requireWhenOption({
        value: toUnixSeconds({ value: resume_date, label: 'Resume Date' }),
        label: 'Resume Date',
        option: 'On a Specific Date',
      });
    }
    return await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.POST,
      path: `/subscriptions/${encodeId({ value: subscription_id, label: 'Subscription ID' })}/resume`,
      operation: 'resume subscription',
      body,
    });
  },
});
