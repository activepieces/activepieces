import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioAi } from '../common/ai-helpers';
import { bexioOutputSchemas } from '../common/output-schemas';

export const sendSalesInvoiceAction = createAction({
  auth: bexioAuth,
  name: 'send_sales_invoice',
  classification: 'WRITE',
  displayName: 'Send Sales Invoice',
  description: 'Send a sales invoice to an email address',
  audience: 'human',
  outputSchema: bexioOutputSchemas.successOutputSchema,
  aiMetadata: { description: 'Emails an existing Bexio sales invoice to a recipient, with subject and message body, optionally marking the invoice as open and attaching the PDF. Use to deliver an invoice to a customer; pick Export Invoice to PDF if you only need the file. Requires the invoice id and a recipient email, and the message must contain a "[Network Link]" placeholder. Not idempotent: each call sends another email.', idempotent: false },
  props: {
    invoice_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Invoice',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const invoices = await bexioAi.listAll<Array<{
            id: number;
            document_nr: string;
            title?: string | null;
            contact_id?: number | null;
            total?: string;
            kb_item_status_id?: number;
          }>[number]>({ auth, path: '/2.0/kb_invoice' });

          return {
            disabled: false,
            placeholder: invoices.truncated ? bexioAi.truncatedPlaceholder({ count: invoices.items.length }) : undefined,
            options: invoices.items.map((invoice) => {
              const label = invoice.title
                ? `${invoice.document_nr} - ${invoice.title}`
                : invoice.document_nr;
              return {
                label,
                value: invoice.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load invoices',
            options: [],
          };
        }
      },
    }),
    recipient_email: Property.ShortText({
      displayName: 'Recipient Email',
      placeholder: 'billing@example.ch',
      required: true,
    }),
    subject: Property.ShortText({
      displayName: 'Subject',
      description: 'Email subject line',
      required: true,
    }),
    networkLinkNote: Property.MarkDown({
      value: 'The message must contain [Network Link]. Bexio replaces it with the invoice link.',
      variant: MarkdownVariant.WARNING,
    }),
    message: Property.LongText({
      displayName: 'Message',
      placeholder: 'Your invoice: [Network Link]',
      required: true,
    }),
    mark_as_open: Property.Checkbox({
      displayName: 'Mark as Open',
      description: 'Set the invoice status to open.',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
    attach_pdf: Property.Checkbox({
      displayName: 'Attach PDF',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    { key: 'invoice', display: 'section', label: 'Invoice', icon: 'file', props: ['invoice_id', 'mark_as_open', 'attach_pdf'] },
    { key: 'email', display: 'section', label: 'Email', icon: 'send', props: ['recipient_email', 'subject', 'networkLinkNote', 'message'] },
  ],
  async run({ auth, propsValue }) {
    const client = new BexioClient(auth);
    const invoiceId = propsValue['invoice_id'] as number;
    const recipientEmail = propsValue['recipient_email'] as string;
    const subject = propsValue['subject'] as string;
    const message = propsValue['message'] as string;
    const markAsOpen = propsValue['mark_as_open'] as boolean | undefined;
    const attachPdf = propsValue['attach_pdf'] as boolean | undefined;

    const requestBody: Record<string, unknown> = {
      recipient_email: recipientEmail,
      subject,
      message,
    };

    if (markAsOpen !== undefined) {
      requestBody['mark_as_open'] = markAsOpen;
    }

    if (attachPdf !== undefined) {
      requestBody['attach_pdf'] = attachPdf;
    }

    const response = await client.post<{
      success: boolean;
    }>(`/2.0/kb_invoice/${invoiceId}/send`, requestBody);

    return response;
  },
});

