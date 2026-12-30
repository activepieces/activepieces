import { stripeProps } from '../common/props';
import { stripeApi } from '../common/api';
import { stripeClient } from '../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../auth';

import { refundOutputSchema } from '../output-schemas';
export const stripeCreateRefund = createAction({
  name: 'create_refund',
  classification: 'WRITE',
  auth: stripeAuth,
  displayName: 'Create Refund',
  description: 'Refund all or part of a successful payment.',
  audience: 'human',
  aiMetadata: {
    description:
      'Issues a refund against a payment identified by its PaymentIntent ID; refunds the full amount by default, or a partial amount if one is given, with an optional reason. Use to return funds to a customer for a captured payment. Not idempotent: each call creates a new refund and moves money again.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'refund',
      display: 'section',
      label: 'Refund',
      icon: 'tag',
      props: ['payment_intent', 'refund_type', 'amount', 'reason'],
    },
  ],
  props: {
    payment_intent: stripeProps.paymentIntent({ required: true }),
    refund_type: Property.StaticDropdown({
      displayName: 'Refund Type',
      description: 'Partial refunds only the Amount below.',
      required: false,
      defaultValue: 'full',
      options: {
        options: [
          { label: 'Full Payment', value: 'full' },
          { label: 'Partial', value: 'partial' },
        ],
      },
    }),
    amount: Property.Number({
      displayName: 'Amount',
      description: 'Amount to refund when Refund Type is Partial, e.g. 12.99.',
      required: false,
    }),
    reason: Property.StaticDropdown({
      displayName: 'Reason',
      required: false,
      options: {
        options: [
          { label: 'Duplicate', value: 'duplicate' },
          { label: 'Fraudulent', value: 'fraudulent' },
          { label: 'Requested by Customer', value: 'requested_by_customer' },
        ],
      },
    }),
    metadata: Property.Json({
      displayName: 'Metadata',
      description: 'Extra key/value data to store on the refund.',
      required: false,
      advanced: true,
    }),
  },
  outputSchema: refundOutputSchema,
  async run(context) {
    const { payment_intent, refund_type, amount, reason, metadata } =
      context.propsValue;
    const hasAmount = amount !== undefined && amount !== null;

    if (refund_type === 'partial' && !hasAmount) {
      throw new Error(
        'Add an Amount to refund, or set Refund Type to Full Payment.'
      );
    }
    if (refund_type === 'full' && hasAmount) {
      throw new Error('Clear Amount, or set Refund Type to Partial.');
    }

    const body: { [key: string]: unknown } = {
      payment_intent: payment_intent,
    };

    if (hasAmount) {
      body.amount = await stripeApi.refundAmount({
        auth: context.auth,
        paymentIntentId: payment_intent,
        amount,
      });
    }
    if (reason) {
      body.reason = reason;
    }
    if (metadata && typeof metadata === 'object') {
      Object.keys(metadata).forEach((key) => {
        body[`metadata[${key}]`] = metadata[key];
      });
    }

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/refunds',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body,
    });

    return response;
  },
});
