import { createAction, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioAi } from '../common/ai-helpers';
import { bexioOutputSchemas } from '../common/output-schemas';

export const exportInvoicePdfAction = createAction({
  auth: bexioAuth,
  name: 'export_invoice_pdf',
  classification: 'READ',
  displayName: 'Export Invoice as PDF',
  description: 'Export an existing sales invoice as a PDF document',
  audience: 'human',
  outputSchema: bexioOutputSchemas.legacyPdfOutputSchema,
  aiMetadata: { description: 'Renders an existing Bexio sales invoice as a PDF and returns the downloadable file, keyed by the invoice id. Use when an agent needs the document itself (to attach or store); pick Send Sales Invoice to email it to a recipient instead. Optionally toggle the letterhead. Read-only and idempotent: it generates the file without changing the invoice.', idempotent: true },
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
    logopaper: Property.StaticDropdown({
      displayName: 'Letterhead',
      required: false,
      defaultValue: 1,
      options: {
        disabled: false,
        options: [
          { label: 'With Letterhead', value: 1 },
          { label: 'Without Letterhead', value: 0 },
        ],
      },
    }),
  },
  propertyGroups: [
    { key: 'invoice', display: 'section', label: 'Invoice', icon: 'file', props: ['invoice_id', 'logopaper'] },
  ],
  async run({ auth, propsValue, files }) {
    const client = new BexioClient(auth);
    const invoiceId = propsValue['invoice_id'] as number;
    const logopaper = propsValue['logopaper'] as number | undefined;

    const queryParams: Record<string, string> = {};
    if (logopaper !== undefined) {
      queryParams['logopaper'] = logopaper.toString();
    }

    const response = await client.get<{
      name: string;
      size: number;
      mime: string;
      content: string;
    }>(`/2.0/kb_invoice/${invoiceId}/pdf`, queryParams);

    const fileName = response.name || `invoice_${invoiceId}.pdf`;

    const fileUrl = await files.write({
      fileName,
      data: Buffer.from(response.content, 'base64'),
    });

    return {
      file: fileUrl,
      fileName,
      size: response.size,
      mimeType: response.mime,
    };
  },
});

