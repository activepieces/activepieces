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

export const xeroAddItemsToSalesInvoice = createAction({
  auth: xeroAuth,
  name: 'xero_add_items_to_sales_invoice',
  classification: 'WRITE',
  displayName: 'Add Items to Sales Invoice',
  description: 'Adds line items to an existing sales invoice.',
  audience: 'human',
  aiMetadata: {
    description:
      'Append new line items to an existing ACCREC sales invoice, preserving its current lines (the action fetches the invoice and merges). Pick this to add charges to an invoice without touching existing lines; to edit or replace existing lines use Update Sales Invoice instead. Not idempotent: re-running appends the same items again. AUTHORISED invoices require the allow-authorised flag.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.invoiceEnvelope,
  propertyGroups: [
    { key: 'invoice', display: 'section', label: 'Invoice', icon: 'file', props: ['tenant_id', 'invoice_id'] },
    { key: 'lines', display: 'section', label: 'Line Items', icon: 'tag', props: ['new_line_items'] },
  ],
  props: {
    tenant_id: props.tenant_id,
    invoice_id: props.invoice_id(true),
    allow_authorised: Property.Checkbox({
      displayName: 'Allow Authorised Invoices',
      description: 'Not used: Xero decides which invoices accept new lines.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
    new_line_items: Property.Array({
      displayName: 'New Line Items',
      description: 'Each line needs a Description.',
      required: true,
      properties: {
        Description: Property.ShortText({ displayName: 'Description', required: true }),
        Quantity: Property.Number({ displayName: 'Quantity', required: false }),
        UnitAmount: Property.Number({ displayName: 'Unit Amount', required: false }),
        AccountCode: Property.ShortText({ displayName: 'Account Code', required: false }),
        ItemCode: Property.ShortText({ displayName: 'Item Code', required: false }),
        TaxType: Property.ShortText({ displayName: 'Tax Type', required: false }),
        DiscountRate: Property.Number({ displayName: 'Discount', description: 'Percent.', required: false }),
      },
    }),
  },
  async run(context) {
    const { tenant_id, invoice_id, new_line_items } = context.propsValue as {
      tenant_id: string;
      invoice_id: string;
      new_line_items: Record<string, unknown>[];
    };

    const getUrl = `https://api.xero.com/api.xro/2.0/Invoices/${invoice_id}`;
    const getRequest: HttpRequest = {
      method: HttpMethod.GET,
      url: getUrl,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: (context.auth as any).access_token,
      },
      queryParams: { unitdp: '4' },
      headers: { 'Xero-Tenant-Id': tenant_id },
    };
    const getResp = await httpClient.sendRequest<any>(getRequest);
    if (getResp.status !== 200) {
      return getResp;
    }

    const existingInvoice = getResp.body?.Invoices?.[0];
    if (!existingInvoice) {
      throw new Error('Invoice not found.');
    }

    const existingLineItems = (existingInvoice.LineItems || []).map((li: any) => ({
      LineItemID: li.LineItemID,
      Description: li.Description,
      Quantity: li.Quantity,
      UnitAmount: li.UnitAmount,
      AccountCode: li.AccountCode,
      TaxType: li.TaxType,
      DiscountRate: li.DiscountRate,
      ItemCode: li.ItemCode,
      Tracking: li.Tracking,
    }));

    const mergedLineItems = [
      ...existingLineItems,
      ...new_line_items,
    ];

    const postUrl = `https://api.xero.com/api.xro/2.0/Invoices/${invoice_id}`;
    const body = {
      Invoices: [
        {
          Type: 'ACCREC',
          LineItems: mergedLineItems,
        },
      ],
    };

    const postRequest: HttpRequest = {
      method: HttpMethod.POST,
      url: postUrl,
      body,
      queryParams: { unitdp: '4' },
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: (context.auth as any).access_token,
      },
      headers: { 'Xero-Tenant-Id': tenant_id },
    };

    const updateResp = await httpClient.sendRequest(postRequest);
    if (updateResp.status === 200) {
      return updateResp.body;
    }
    return updateResp;
  },
});


