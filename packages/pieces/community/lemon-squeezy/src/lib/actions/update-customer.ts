import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { lemonSqueezyAuth } from '../common/auth';
import { numericId, patchRecord, seg } from '../common/client';
import { countryCode } from '../common/validation';
import { flatFields, recordSchema } from '../common/output-schemas';

export const updateCustomer = createAction({
  auth: lemonSqueezyAuth,
  name: 'update_customer',
  displayName: 'Update Customer',
  description: "Update a customer's details or archive the customer.",
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Updates a Lemon Squeezy customer by ID: name, email, city, region, country (2-letter code), or archives the customer, who then no longer receives marketing emails. Only the fields you provide change; at least one is required. Idempotent: repeating the same update leaves the customer unchanged.',
    idempotent: true,
  },
  outputSchema: recordSchema(flatFields.customer),
  props: {
    customerId: Property.ShortText({
      displayName: 'Customer ID',
      description: 'Numeric ID from Find Customer by Email or List Customers.',
      required: true,
      placeholder: '123456',
    }),
    changesInfo: Property.MarkDown({
      value: 'Fields you leave empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({ displayName: 'Name', required: false, placeholder: 'Jane Doe', width: 'half' }),
    email: Property.ShortText({ displayName: 'Email', required: false, placeholder: 'jane@example.com', width: 'half' }),
    city: Property.ShortText({ displayName: 'City', required: false, placeholder: 'Austin', width: 'half' }),
    region: Property.ShortText({ displayName: 'Region', required: false, placeholder: 'Texas', width: 'half' }),
    country: Property.ShortText({ displayName: 'Country', description: 'Two-letter country code.', required: false, placeholder: 'US' }),
    archive: Property.Checkbox({
      displayName: 'Archive Customer',
      description: 'An archived customer no longer receives marketing emails.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    { key: 'customer', display: 'section', label: 'Customer', icon: 'user', props: ['customerId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['changesInfo', 'name', 'email', 'city', 'region', 'country', 'archive'] },
  ],
  async run(context) {
    const { auth, propsValue } = context;
    const id = numericId({ value: propsValue.customerId, label: 'Customer ID' });
    const attributes: Record<string, unknown> = {};
    if (propsValue.name) attributes['name'] = propsValue.name;
    if (propsValue.email) attributes['email'] = propsValue.email;
    if (propsValue.city) attributes['city'] = propsValue.city;
    if (propsValue.region) attributes['region'] = propsValue.region;
    if (propsValue.country) attributes['country'] = countryCode(propsValue.country);
    if (propsValue.archive === true) attributes['status'] = 'archived';
    if (Object.keys(attributes).length === 0) {
      throw new Error('Nothing to update: provide at least one field or tick Archive Customer.');
    }
    return patchRecord({ apiKey: auth.secret_text, type: 'customers', path: `/customers/${seg({ value: id, label: 'Customer ID' })}`, id: id, attributes: attributes });
  },
});
