import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroUpdateSalesInvoice = createAction({
  auth: xeroAuth,
  name: 'xero_update_sales_invoice',
  classification: 'WRITE',
  displayName: 'Update Sales Invoice',
  description: 'Updates details of an existing sales invoice (ACCREC).',
  audience: 'human',
  aiMetadata: {
    description:
      'Update an existing ACCREC sales invoice identified by its ID, changing fields like reference, due date, status, contact, or line items. By default line-item changes merge into the existing lines (matching by LineItemID, appending new ones); enable Replace All Line Items to overwrite the full set instead. AUTHORISED invoices can only be edited when the allow-authorised flag is set. Not idempotent when line items without a LineItemID are passed in merge mode, because each run appends them again; field-only changes converge.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.invoiceEnvelope,
  propertyGroups: [
    { key: 'invoice', display: 'section', label: 'Invoice', icon: 'file', props: ['tenant_id', 'allow_authorised', 'invoice_id'] },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: [
        'info',
        'contact_id',
        'reference',
        'due_date',
        'invoice_number',
        'url',
        'status',
        'branding_theme_id',
        'sent_to_contact',
      ],
    },
    { key: 'lines', display: 'section', label: 'Line Items', icon: 'tag', props: ['replace_all_line_items', 'line_items'] },
  ],
  props: {
    tenant_id: props.tenant_id,
    allow_authorised: Property.Checkbox({
      displayName: 'Allow Authorised Invoices',
      description: 'Also lists authorised invoices; Xero allows only limited changes.',
      required: false,
      defaultValue: false,
    }),
    invoice_id: props.editable_sales_invoice_id(true),
    info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    reference: Property.ShortText({ displayName: 'Reference', required: false, width: 'half' }),
    due_date: Property.ShortText({
      displayName: 'Due Date',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-01-31',
      required: false,
      width: 'half',
    }),
    invoice_number: Property.ShortText({
      displayName: 'Invoice Number',
      required: false,
    }),
    branding_theme_id: props.branding_theme_id(false),
    url: Property.ShortText({ displayName: 'Source URL', description: 'A link back to the source document.', required: false }),
    contact_id: props.contact_dropdown(false),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        options: [
          { label: 'Draft', value: 'DRAFT' },
          { label: 'Submitted', value: 'SUBMITTED' },
          { label: 'Authorised', value: 'AUTHORISED' },
          { label: 'Voided', value: 'VOIDED' },
          { label: 'Deleted', value: 'DELETED' },
        ],
      },
    }),
    sent_to_contact: Property.Checkbox({
      displayName: 'Mark as Sent to Contact',
      description: 'Marks it as sent. Leave off to keep its current sent state.',
      required: false,
      defaultValue: false,
    }),
    replace_all_line_items: Property.Checkbox({
      displayName: 'Replace All Line Items',
      description: 'On: only the lines below remain. Off: they update or add to the current lines.',
      required: false,
      defaultValue: false,
    }),
    line_items: Property.Array({
      displayName: 'Line Items',
      description: 'Fill LineItemID to change an existing line; leave it empty to add one.',
      required: false,
      properties: {
        LineItemID: Property.ShortText({ displayName: 'LineItemID', required: false }),
        Description: Property.ShortText({ displayName: 'Description', required: false }),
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
    const {
      tenant_id,
      invoice_id,
      reference,
      due_date,
      invoice_number,
      branding_theme_id,
      url,
      contact_id,
      status,
      sent_to_contact,
      replace_all_line_items,
      line_items,
    } = context.propsValue as any;

    const baseUrl = 'https://api.xero.com/api.xro/2.0/Invoices';

    let finalLineItems: any[] | undefined = undefined;
    if (Array.isArray(line_items) && line_items.length > 0) {
      if (replace_all_line_items) {
        finalLineItems = line_items;
      } else {
        // Fetch existing invoice to merge line items safely
        const getReq: HttpRequest = {
          method: HttpMethod.GET,
          url: `${baseUrl}/${invoice_id}`,
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (context.auth as any).access_token,
          },
          queryParams: { unitdp: '4' },
          headers: { 'Xero-Tenant-Id': tenant_id },
        };
        const getResp = await httpClient.sendRequest<any>(getReq);
        if (getResp.status !== 200) {
          return getResp;
        }
        const existing = getResp.body?.Invoices?.[0];
        const existingLines: any[] = existing?.LineItems ?? [];

        // Map existing by LineItemID for quick update
        const idToExisting: Record<string, any> = {};
        for (const li of existingLines) {
          if (li.LineItemID) idToExisting[li.LineItemID] = li;
        }

        // Start with existing lines
        const merged: any[] = existingLines.map((li) => ({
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

        // Apply updates and collect new lines
        for (const upd of line_items) {
          if (upd.LineItemID && idToExisting[upd.LineItemID]) {
            const idx = merged.findIndex((m) => m.LineItemID === upd.LineItemID);
            if (idx >= 0) {
              merged[idx] = { ...merged[idx], ...withoutBlankValues({ line: upd }) };
            }
          } else {
            // New line (no LineItemID)
            merged.push(withoutBlankValues({ line: upd }));
          }
        }

        finalLineItems = merged;
      }
    }

    const body: Record<string, unknown> = {
      Invoices: [
        {
          InvoiceID: invoice_id,
          Type: 'ACCREC',
          ...(reference ? { Reference: reference } : {}),
          ...(due_date ? { DueDate: due_date } : {}),
          ...(invoice_number ? { InvoiceNumber: invoice_number } : {}),
          ...(branding_theme_id ? { BrandingThemeID: branding_theme_id } : {}),
          ...(url ? { Url: url } : {}),
          ...(contact_id ? { Contact: { ContactID: contact_id } } : {}),
          ...(status ? { Status: status } : {}),
          ...(sent_to_contact === true ? { SentToContact: true } : {}),
          ...(finalLineItems ? { LineItems: finalLineItems } : {}),
        },
      ],
    };

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url: `${baseUrl}/${invoice_id}`,
      body,
      queryParams: { unitdp: '4' },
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

function withoutBlankValues({ line }: { line: Record<string, unknown> }): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(line).filter(([, value]) => value !== undefined && value !== null && value !== '')
  );
}
