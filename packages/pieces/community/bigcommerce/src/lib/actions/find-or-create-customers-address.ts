import { createAction } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { addressInputProps, customerDropdown } from '../common/props';
import { findOrCreateAddressOutputSchema } from '../common/schemas';
import { parsePositiveIntId, runFindOrCreateCustomerAddress } from '../common/shared-runs';

export const findOrCreateCustomersAddress = createAction({
  auth: bigcommerceAuth,
  name: 'findOrCreateCustomersAddress',
  classification: 'WRITE',
  displayName: 'Find or Create Customer’s Address',
  description: 'Finds an address with the same name, address lines, city, postal code and country, or creates it',
  audience: 'human',
  aiMetadata: {
    description:
      'For a customer picked from a dropdown, returns the address with the same name, address lines, city, postal code and country, or creates it. Agents should use Find or Create Customer Address (AI). Idempotent: repeated calls reuse the matching address.',
    idempotent: true,
  },
  outputSchema: findOrCreateAddressOutputSchema,
  props: {
    customer_id: customerDropdown({
      required: true,
    }),
    ...addressInputProps,
  },
  async run(context) {
    const { customer_id, ...address } = context.propsValue;
    return await runFindOrCreateCustomerAddress({
      auth: context.auth.props,
      customerId: parsePositiveIntId({ value: customer_id, field: 'Customer' }),
      address,
    });
  },
});
