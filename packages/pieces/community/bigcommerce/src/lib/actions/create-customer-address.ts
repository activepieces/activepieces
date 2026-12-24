import { createAction } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { addressInputProps, customerDropdown } from '../common/props';
import { createdAddressListOutputSchema } from '../common/schemas';
import { parsePositiveIntId, runCreateCustomerAddress } from '../common/shared-runs';

export const createCustomerAddress = createAction({
  auth: bigcommerceAuth,
  name: 'createCustomerAddress',
  classification: 'WRITE',
  displayName: 'Create Customer Address',
  description: "Creates a customer's address. An address the customer already has is returned, not added twice.",
  audience: 'human',
  aiMetadata: {
    description:
      'Adds a new address to an existing BigCommerce customer selected from a dropdown. Agents should use Create Customer Address (AI). Returns { data: [address], already_existed }. Idempotent: BigCommerce does not store an identical address twice, so a repeat returns the stored one with already_existed true.',
    idempotent: true,
  },
  outputSchema: createdAddressListOutputSchema,
  props: {
    customer_id: customerDropdown({
      required: true,
    }),
    ...addressInputProps,
  },
  async run(context) {
    const { customer_id, ...address } = context.propsValue;
    return await runCreateCustomerAddress({
      auth: context.auth.props,
      customerId: parsePositiveIntId({ value: customer_id, field: 'Customer' }),
      address,
    });
  },
});
