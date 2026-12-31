import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { invoiceninjaAuth } from '../common/auth';
import { invoiceNinjaClient } from '../common/client';
import { invoiceNinjaOutputSchemas } from '../common/output-schemas';

export const createClient = createAction({
  auth: invoiceninjaAuth,
  name: 'create_client',
  classification: 'WRITE',
  displayName: 'Create Client',
  description: 'Creates a new client with a primary contact in Invoice Ninja.',
  audience: 'both',
  aiMetadata: {
    description: 'Creates an Invoice Ninja client with one primary contact. Requires business name, contact email, address line 1 and city; contact names, phone, VAT number, notes, address line 2, state and postcode are optional. Returns {data: client} with the new client id at data.id. Not idempotent: each call creates a new client even if one with the same email exists, so use Find Clients first.',
    idempotent: false,
  },
  outputSchema: invoiceNinjaOutputSchemas.legacyClientCreated,
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['duplicate_info', 'client_first_name', 'client_last_name', 'client_email', 'client_phone', 'client_send_email'] },
    { key: 'business', display: 'section', label: 'Business', icon: 'tag', props: ['client_business_name', 'client_tax_no', 'client_private_notes'] },
    { key: 'address', display: 'section', label: 'Address', icon: 'location', props: ['client_address1', 'client_address2', 'client_city', 'client_state', 'client_postcode'] },
  ],
  props: {
    duplicate_info: Property.MarkDown({
      value: 'Each run creates a new client, even if one already uses this email. Use **Get Client by Email** first to check.',
      variant: MarkdownVariant.INFO,
    }),
    client_first_name: Property.ShortText({ displayName: 'First Name', required: false, width: 'half' }),
    client_last_name: Property.ShortText({ displayName: 'Last Name', required: false, width: 'half' }),
    client_email: Property.ShortText({ displayName: 'Email', description: 'The contact Invoice Ninja sends documents to.', placeholder: 'jane@example.com', required: true }),
    client_phone: Property.ShortText({ displayName: 'Phone', placeholder: '+1 555 0100', required: false }),
    client_send_email: Property.Checkbox({
      displayName: 'Email Invoices to This Contact',
      description: "Invoice Ninja emails a client's only contact even when this is off.",
      defaultValue: false,
      required: false,
    }),
    client_business_name: Property.ShortText({ displayName: 'Business Name', description: 'The company or person you bill.', placeholder: 'Acme Inc.', required: true }),
    client_tax_no: Property.ShortText({ displayName: 'VAT Number', description: 'Leave empty for a private person.', required: false }),
    client_private_notes: Property.LongText({ displayName: 'Private Notes', description: 'Only your team sees these notes.', required: false }),
    client_address1: Property.ShortText({ displayName: 'Address Line 1', placeholder: '12 Main Street', required: true }),
    client_address2: Property.ShortText({ displayName: 'Address Line 2', placeholder: 'Suite 4', required: false }),
    client_city: Property.ShortText({ displayName: 'City', required: true }),
    client_state: Property.ShortText({ displayName: 'State / County', required: false, width: 'half' }),
    client_postcode: Property.ShortText({ displayName: 'Postcode', required: false, width: 'half' }),
  },
  async run({ auth, propsValue }) {
    const name = invoiceNinjaClient.optionalText(propsValue.client_business_name);
    const email = invoiceNinjaClient.optionalText(propsValue.client_email);
    if (name === undefined) throw new Error('Business Name is required.');
    if (email === undefined || !/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('Email must be a valid email address.');
    const body = invoiceNinjaClient.compact({
      name,
      private_notes: invoiceNinjaClient.optionalText(propsValue.client_private_notes),
      address1: invoiceNinjaClient.optionalText(propsValue.client_address1),
      address2: invoiceNinjaClient.optionalText(propsValue.client_address2),
      city: invoiceNinjaClient.optionalText(propsValue.client_city),
      state: invoiceNinjaClient.optionalText(propsValue.client_state),
      postal_code: invoiceNinjaClient.optionalText(propsValue.client_postcode),
      vat_number: invoiceNinjaClient.optionalText(propsValue.client_tax_no),
      contacts: [
        invoiceNinjaClient.compact({
          first_name: invoiceNinjaClient.optionalText(propsValue.client_first_name),
          last_name: invoiceNinjaClient.optionalText(propsValue.client_last_name),
          phone: invoiceNinjaClient.optionalText(propsValue.client_phone),
          email,
          send_email: propsValue.client_send_email === true,
          is_primary: true,
        }),
      ],
    });
    return invoiceNinjaClient.envelopeOf(
      await invoiceNinjaClient.request({ auth: auth.props, method: HttpMethod.POST, path: '/clients', body }),
    );
  },
});
