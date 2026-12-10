import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, cleanObject, encodeId } from '../common/client';
import { customerEnvelopeSchema } from '../common/output-schemas';

export const updateCustomer = createAction({
  name: 'update_customer',
  classification: 'WRITE',
  auth: chargebeeAuth,
  displayName: 'Update Customer',
  description:
    'Update a Chargebee customer. Only the fields you fill in are changed.',
  audience: 'both',
  aiMetadata: {
    description:
      'Update contact and billing-preference fields of an existing Chargebee customer by customer ID. Only fields given a non-empty value are sent; blank or omitted fields are left unchanged (this action cannot clear a field). Metadata, when given, replaces the customer metadata as a whole. Does not change the billing address or VAT number. Idempotent: repeating the same update leaves the customer in the same state.',
    idempotent: true,
  },
  outputSchema: customerEnvelopeSchema,
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      required: true,
    }),
    first_name: Property.ShortText({ displayName: 'First Name', required: false }),
    last_name: Property.ShortText({ displayName: 'Last Name', required: false }),
    email: Property.ShortText({ displayName: 'Email', required: false }),
    company: Property.ShortText({ displayName: 'Company', required: false }),
    phone: Property.ShortText({ displayName: 'Phone', required: false }),
    locale: Property.ShortText({
      displayName: 'Locale',
      description: 'For example: en-US, fr-CA.',
      required: false,
    }),
    auto_collection: Property.StaticDropdown({
      displayName: 'Auto Collection',
      required: false,
      options: {
        options: [
          { label: 'On', value: 'on' },
          { label: 'Off', value: 'off' },
        ],
      },
    }),
    net_term_days: Property.Number({
      displayName: 'Net Term Days',
      required: false,
    }),
    taxability: Property.StaticDropdown({
      displayName: 'Taxability',
      required: false,
      options: {
        options: [
          { label: 'Taxable', value: 'taxable' },
          { label: 'Exempt', value: 'exempt' },
        ],
      },
    }),
    invoice_notes: Property.LongText({
      displayName: 'Invoice Notes',
      required: false,
    }),
    meta_data: Property.Object({
      displayName: 'Metadata',
      description: 'Replaces the customer metadata when provided.',
      required: false,
    }),
  },
  async run(context) {
    const {
      customer_id,
      first_name,
      last_name,
      email,
      company,
      phone,
      locale,
      auto_collection,
      net_term_days,
      taxability,
      invoice_notes,
      meta_data,
    } = context.propsValue;
    const path = `/customers/${encodeId({ value: customer_id, label: 'Customer ID' })}`;
    const body = cleanObject({
      first_name: trimmed(first_name),
      last_name: trimmed(last_name),
      email: trimmed(email),
      company: trimmed(company),
      phone: trimmed(phone),
      locale: trimmed(locale),
      auto_collection,
      net_term_days,
      taxability,
      invoice_notes: trimmed(invoice_notes),
      meta_data:
        meta_data && Object.keys(meta_data).length > 0
          ? JSON.stringify(meta_data)
          : undefined,
    });
    if (Object.keys(body).length === 0) {
      throw new Error('Provide at least one field to update.');
    }
    return await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.POST,
      path,
      operation: 'update customer',
      body,
    });
  },
});

function trimmed(value: string | undefined): string | undefined {
  return typeof value === 'string' ? value.trim() : value;
}
