import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { squareAuth } from '../auth';
import { squareInputs } from '../common/inputs';
import { squareOps } from '../common/operations';
import { squareProps } from '../common/props';
import { squareOutputSchemas } from '../output-schemas';

export const updateCustomerAction = createAction({
  name: 'update_customer',
  classification: 'WRITE',
  auth: squareAuth,
  displayName: 'Update Customer',
  description: 'Changes fields on a customer profile. Empty fields keep their current value.',
  audience: 'human',
  aiMetadata: {
    description: 'Updates a Square customer picked from a list; agents use Update Customer (by ID). Only filled fields change. Setting the same values again is safe.',
    idempotent: true,
  },
  props: {
    customer_id: squareProps.customer({ required: true }),
    keep_info: Property.MarkDown({ value: 'Empty fields keep their current value.', variant: MarkdownVariant.INFO }),
    ...squareProps.customerFields({ keepHint: false }),
    clear_fields: squareProps.clearCustomerFields(),
  },
  propertyGroups: [
    { key: 'customer', display: 'section', label: 'Customer to Update', icon: 'user', props: ['customer_id', 'keep_info'] },
    { key: 'name', display: 'section', label: 'Name', icon: 'user', props: ['given_name', 'family_name', 'company_name', 'nickname'] },
    { key: 'contact', display: 'section', label: 'Contact', icon: 'inbox', props: ['email_address', 'phone_number', 'birthday', 'reference_id', 'note'] },
    { key: 'address', display: 'section', label: 'Address', icon: 'location', props: ['address_line_1', 'address_line_2', 'city', 'state', 'postal_code', 'country'] },
  ],
  outputSchema: squareOutputSchemas.customer,
  async run(context) {
    const customerId = squareInputs.requireId({ value: context.propsValue.customer_id, label: 'Customer' });
    return squareOps.updateCustomer({ auth: context.auth, customerId, props: context.propsValue });
  },
});
