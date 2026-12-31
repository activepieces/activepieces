import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const createOrgPaymentAction = createAction({
  name: 'create_org_payment',
  classification: 'WRITE',
  displayName: 'Create Organization Payment Info',
  description: 'Create payment information for your organization',
  audience: 'both',
  aiMetadata: { description: 'Zoo ignores the payment method ID sent by this action, so it does not attach or change a payment method. It still creates the billing record, so do not call it to test. Use for the org (the user has separate payment actions).', idempotent: false },
  auth: zooAuth,
  // category: 'Payments',
  props: {
    notice: Property.MarkDown({
      value: 'Zoo ignores the payment method ID sent here, but this step still creates your billing record. Set your payment method in your Zoo account instead.',
      variant: MarkdownVariant.WARNING,
    }),
    paymentMethodId: Property.ShortText({
      displayName: 'Payment Method ID',
      required: true,
      description: 'The "id" field from List Organization Payment Methods.',
    }),
  },
  async run({ auth, propsValue }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: 'https://api.zoo.dev/org/payment',
      headers: {
        Authorization: `Bearer ${auth.secret_text}`,
      },
      body: {
        payment_method_id: propsValue.paymentMethodId,
      },
    });
    return response.body;
  },
});
