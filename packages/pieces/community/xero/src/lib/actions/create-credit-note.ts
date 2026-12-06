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

export const xeroCreateCreditNote = createAction({
  auth: xeroAuth,
  name: 'xero_create_credit_note',
  classification: 'WRITE',
  displayName: 'Create Credit Note',
  description: 'Creates a new credit note for a contact.',
  audience: 'human',
  aiMetadata: {
    description:
      'Create a new Xero credit note for a contact, either accounts-receivable (ACCRECCREDIT, customer refunds) or accounts-payable (ACCPAYCREDIT, supplier credits), with optional line items and status. Pick this to issue credit; to apply it against an invoice afterward use Allocate Credit Note to Invoice. Not idempotent: each call creates another credit note. Reference is honored only for ACCRECCREDIT.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.creditNoteEnvelope,
  props: {
    tenant_id: props.tenant_id,
    type: Property.StaticDropdown({
      displayName: 'Type',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Sales', value: 'ACCRECCREDIT', description: 'For a customer', icon: 'user' },
          { label: 'Purchase', value: 'ACCPAYCREDIT', description: 'From a supplier', icon: 'inbox' },
        ],
      },
      defaultValue: 'ACCRECCREDIT',
    }),
    contact_id: props.contact_dropdown(true),
    date: Property.ShortText({
      displayName: 'Date',
      description: 'YYYY-MM-DD. Defaults to today.',
      placeholder: '2026-01-31',
      width: 'half',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      width: 'half',
      required: false,
      options: {
        options: [
          { label: 'Draft', value: 'DRAFT' },
          { label: 'Authorised', value: 'AUTHORISED' },
        ],
      },
      defaultValue: 'DRAFT',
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
    credit_note_number: Property.ShortText({
      displayName: 'Credit Note Number',
      description: 'Leave empty to let Xero number it.',
      width: 'half',
      required: false,
    }),
    reference: Property.ShortText({
      displayName: 'Reference',
      description: 'Sales credit notes only.',
      width: 'half',
      required: false,
    }),
    currency_code: Property.ShortText({
      displayName: 'Currency Code',
      description: 'Three-letter code, such as USD.',
      placeholder: 'USD',
      required: false,
    }),
    branding_theme_id: props.branding_theme_id(false),
    line_items: Property.Array({
      displayName: 'Line Items',
      description: 'At least one line, each with a Description.',
      required: false,
      properties: {
        Description: Property.ShortText({ displayName: 'Description', required: true }),
        Quantity: Property.Number({ displayName: 'Quantity', required: false }),
        UnitAmount: Property.Number({ displayName: 'Unit Amount', required: false }),
        AccountCode: Property.ShortText({ displayName: 'Account Code', required: false }),
        ItemCode: Property.ShortText({ displayName: 'Item Code', required: false }),
        TaxType: Property.ShortText({ displayName: 'Tax Type', required: false }),
      },
    }),
  },
  propertyGroups: [
    {
      key: 'note',
      display: 'section',
      label: 'Credit Note',
      icon: 'file',
      props: ['tenant_id', 'type', 'contact_id', 'credit_note_number', 'reference', 'date', 'status', 'currency_code', 'branding_theme_id'],
    },
    {
      key: 'lines',
      display: 'section',
      label: 'Line Items',
      icon: 'tag',
      props: ['line_items', 'line_amount_types'],
    },
  ],
  async run(context) {
    const {
      tenant_id,
      type,
      contact_id,
      date,
      status,
      line_amount_types,
      credit_note_number,
      reference,
      currency_code,
      branding_theme_id,
      line_items,
    } = context.propsValue;

    const url = 'https://api.xero.com/api.xro/2.0/CreditNotes';

    const payload: Record<string, unknown> = {
      CreditNotes: [
        {
          Type: type,
          Contact: { ContactID: contact_id },
          ...(date ? { Date: date } : {}),
          ...(status ? { Status: status } : {}),
          ...(line_amount_types ? { LineAmountTypes: line_amount_types } : {}),
          ...(currency_code ? { CurrencyCode: currency_code } : {}),
          ...(credit_note_number ? { CreditNoteNumber: credit_note_number } : {}),
          ...(reference && type === 'ACCRECCREDIT' ? { Reference: reference } : {}),
          ...(branding_theme_id ? { BrandingThemeID: branding_theme_id } : {}),
          ...(line_items && Array.isArray(line_items) && line_items.length > 0
            ? { LineItems: line_items }
            : {}),
        },
      ],
    };

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url,
      body: payload,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: (context.auth as any).access_token,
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


