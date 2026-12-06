import { Property, createAction } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroCreateQuoteDraft = createAction({
  auth: xeroAuth,
  name: 'xero_create_quote_draft',
  classification: 'WRITE',
  displayName: 'Create Quote Draft',
  description: 'Creates a new draft quote.',
  audience: 'human',
  aiMetadata: {
    description:
      'Create a new draft sales quote in Xero for a contact, with at least one line item (Description required) plus optional title, summary, terms, and expiry. Pick this to draft a customer-facing quote before it becomes an invoice. Not idempotent: each call creates another quote.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.quoteEnvelope,
  props: {
    tenant_id: props.tenant_id,
    contact_id: props.contact_dropdown(true),
    date: Property.ShortText({
      displayName: 'Date',
      description: 'Quote date, YYYY-MM-DD.',
      placeholder: '2026-01-31',
      width: 'half',
      required: true,
    }),
    expiry_date: Property.ShortText({
      displayName: 'Expiry Date',
      description: 'Expiry date, YYYY-MM-DD.',
      placeholder: '2026-02-28',
      width: 'half',
      required: false,
    }),
    line_item: Property.Object({
      displayName: 'Line Item',
      description: 'One line as key/value pairs: Description, Quantity, UnitAmount, AccountCode.',
      required: true,
      defaultValue: {
        Description: 'Consulting services',
      },
    }),
    line_amount_types: Property.StaticDropdown({
      displayName: 'Line Amount Types',
      description: 'Whether unit amounts include tax.',
      required: false,
      options: {
        options: [
          { label: 'Tax Exclusive', value: 'Exclusive' },
          { label: 'Tax Inclusive', value: 'Inclusive' },
          { label: 'No Tax', value: 'NoTax' },
        ],
      },
    }),
    reference: Property.ShortText({
      displayName: 'Reference',
      width: 'half',
      required: false,
    }),
    quote_number: Property.ShortText({
      displayName: 'Quote Number',
      width: 'half',
      required: false,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      required: false,
    }),
    summary: Property.LongText({
      displayName: 'Summary',
      required: false,
    }),
    terms: Property.LongText({
      displayName: 'Terms',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Quotes are created as drafts.',
      required: false,
      options: {
        options: [
          { label: 'Draft', value: 'DRAFT' },
        ],
      },
      defaultValue: 'DRAFT',
    }),
  },
  propertyGroups: [
    {
      key: 'quote',
      display: 'section',
      label: 'Quote',
      icon: 'file',
      props: ['tenant_id', 'contact_id', 'quote_number', 'reference', 'date', 'expiry_date', 'status'],
    },
    {
      key: 'line',
      display: 'section',
      label: 'Line Item',
      icon: 'tag',
      props: ['line_item', 'line_amount_types'],
    },
    {
      key: 'text',
      display: 'section',
      label: 'Quote Text',
      icon: 'text',
      props: ['title', 'summary', 'terms'],
    },
  ],
  async run(context) {
    const {
      tenant_id,
      contact_id,
      date,
      expiry_date,
      line_item,
      line_amount_types,
      reference,
      quote_number,
      title,
      summary,
      terms,
      status,
    } = context.propsValue;

    const url = 'https://api.xero.com/api.xro/2.0/Quotes';

    const payload: Record<string, unknown> = {
      Quotes: [
        {
          Contact: { ContactID: contact_id },
          Date: date,
          ...(expiry_date ? { ExpiryDate: expiry_date } : {}),
          LineItems: [line_item],
          ...(line_amount_types ? { LineAmountTypes: line_amount_types } : {}),
          ...(reference ? { Reference: reference } : {}),
          ...(quote_number ? { QuoteNumber: quote_number } : {}),
          ...(title ? { Title: title } : {}),
          ...(summary ? { Summary: summary } : {}),
          ...(terms ? { Terms: terms } : {}),
          ...(status ? { Status: status } : {}),
        },
      ],
    };

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url,
      body: payload,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.auth.access_token,
      },
      headers: {
        'Xero-Tenant-Id': tenant_id,
      },
    };

    const result = await httpClient.sendRequest(request);
    if (result.status === 200) {
      return result.body;
    }
    return result;
  },
});


