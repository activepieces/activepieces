import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, encodeId, optionalTrimmed } from '../common/client';
import { subscriptionChangeSchema } from '../common/output-schemas';
import { requireWhenOption, toUnixSeconds } from '../common/time-extra';

export const pauseSubscription = createAction({
  name: 'pause_subscription',
  classification: 'WRITE',
  auth: chargebeeAuth,
  displayName: 'Pause Subscription',
  description: 'Pause a Chargebee subscription now, at term end, on a date or for some billing cycles.',
  audience: 'both',
  aiMetadata: {
    description:
      'Pause an active Chargebee subscription so it stops billing: immediately (status becomes paused), at the end of the current term, on a specific date, or for a number of billing cycles. Optionally set a resume date (not with the billing-cycles option, which resumes after the skipped cycles). Changes the subscription status and billing schedule; use Resume Subscription to undo. Not idempotent: Chargebee rejects pausing a subscription that is already paused or has a scheduled pause.',
    idempotent: false,
  },
  outputSchema: subscriptionChangeSchema,
  props: {
    subscription_id: Property.ShortText({
      displayName: 'Subscription ID',
      required: true,
    }),
    pause_option: Property.StaticDropdown({
      displayName: 'When to Pause',
      required: true,
      defaultValue: 'immediately',
      options: {
        options: [
          { label: 'Immediately', value: 'immediately' },
          { label: 'At End of Current Term', value: 'end_of_term' },
          { label: 'On a Specific Date', value: 'specific_date' },
          { label: 'For a Number of Billing Cycles', value: 'billing_cycles' },
        ],
      },
    }),
    pause_date: Property.ShortText({
      displayName: 'Pause Date',
      description: 'Required when When to Pause is "On a Specific Date". Enter an ISO date such as 2026-12-01T00:00:00Z, or a Unix timestamp in milliseconds.',
      required: false,
    }),
    skip_billing_cycles: Property.Number({
      displayName: 'Billing Cycles to Skip',
      description: 'Required when When to Pause is "For a Number of Billing Cycles".',
      required: false,
    }),
    resume_date: Property.ShortText({
      displayName: 'Resume Date',
      description: 'Optional date to resume automatically. Leave empty to pause indefinitely. Not used with "For a Number of Billing Cycles", which resumes after the skipped cycles. Enter an ISO date such as 2026-12-01T00:00:00Z, or a Unix timestamp in milliseconds.',
      required: false,
    }),
  },
  async run(context) {
    const { subscription_id, pause_option, pause_date, skip_billing_cycles, resume_date } =
      context.propsValue;
    const option = optionalTrimmed(pause_option) ?? 'immediately';
    const body: Record<string, unknown> = { pause_option: option };
    if (option === 'specific_date') {
      body['pause_date'] = requireWhenOption({
        value: toUnixSeconds({ value: pause_date, label: 'Pause Date' }),
        label: 'Pause Date',
        option: 'On a Specific Date',
      });
    }
    if (option === 'billing_cycles') {
      const cycles = Number(skip_billing_cycles);
      if (skip_billing_cycles === undefined || skip_billing_cycles === null || !Number.isInteger(cycles) || cycles < 1) {
        throw new Error('Billing Cycles to Skip must be a whole number of at least 1.');
      }
      body['skip_billing_cycles'] = cycles;
    }
    const resumeAt = toUnixSeconds({ value: resume_date, label: 'Resume Date' });
    if (resumeAt !== undefined && option === 'billing_cycles') {
      throw new Error(
        'Resume Date cannot be used with "For a Number of Billing Cycles": Chargebee resumes the subscription after the skipped cycles and ignores the date. Leave Resume Date empty.'
      );
    }
    if (resumeAt !== undefined) {
      body['resume_date'] = resumeAt;
    }
    return await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.POST,
      path: `/subscriptions/${encodeId({ value: subscription_id, label: 'Subscription ID' })}/pause`,
      operation: 'pause subscription',
      body,
    });
  },
});
