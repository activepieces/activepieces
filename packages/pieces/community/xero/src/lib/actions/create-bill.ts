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

export const xeroCreateBill = createAction({
  auth: xeroAuth,
  name: 'xero_create_bill',
  classification: 'WRITE',
  displayName: 'Create Bill',
  description: 'Creates a bill (a supplier invoice) in Xero.',
  audience: 'human',
  aiMetadata: {
    description:
      'Create a new accounts-payable (ACCPAY) bill from a supplier contact, with at least one line item (Description required) and optional dates, reference, and status. Pick this for money the organization owes a supplier; for customer-facing sales invoices use Create or Update Invoice instead. Not idempotent: each call creates another bill.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.invoiceEnvelope,
  props: {
    tenant_id: props.tenant_id,
    contact_id: props.contact_dropdown(true),
    line_item: Property.Object({
      displayName: 'Line Item',
      description: 'One line as key/value pairs: Description, Quantity, UnitAmount, AccountCode.',
      required: true,
      defaultValue: {
        Description: 'Goods/Services',
      },
    }),
    date: Property.ShortText({
      displayName: 'Date',
      description: 'Bill date, YYYY-MM-DD.',
      placeholder: '2026-01-31',
      width: 'half',
      required: false,
    }),
    due_date: Property.ShortText({
      displayName: 'Due Date',
      description: 'Due date, YYYY-MM-DD.',
      placeholder: '2026-02-28',
      width: 'half',
      required: false,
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
    invoice_number: Property.ShortText({
      displayName: 'Bill Number',
      description: "The supplier's invoice number.",
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Draft unless you pick another status.',
      required: false,
      options: {
        options: [
          { label: 'Draft', value: 'DRAFT' },
          { label: 'Submitted', value: 'SUBMITTED' },
          { label: 'Authorised', value: 'AUTHORISED' },
        ],
      },
      defaultValue: 'DRAFT',
    }),
  },
  propertyGroups: [
    {
      key: 'bill',
      display: 'section',
      label: 'Bill',
      icon: 'file',
      props: ['tenant_id', 'contact_id', 'invoice_number', 'status', 'date', 'due_date'],
    },
    {
      key: 'line',
      display: 'section',
      label: 'Line Item',
      icon: 'tag',
      props: ['line_item', 'line_amount_types'],
    },
  ],
  async run(context) {
    const {
      tenant_id,
      contact_id,
      line_item,
      date,
      due_date,
      line_amount_types,
      invoice_number,
      status,
    } = context.propsValue;

    const url = 'https://api.xero.com/api.xro/2.0/Invoices';

    const payload: Record<string, unknown> = {
      Invoices: [
        {
          Type: 'ACCPAY',
          Contact: { ContactID: contact_id },
          LineItems: [line_item],
          ...(date ? { Date: date } : {}),
          ...(due_date ? { DueDate: due_date } : {}),
          ...(line_amount_types ? { LineAmountTypes: line_amount_types } : {}),
          ...(invoice_number ? { InvoiceNumber: invoice_number } : {}),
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


