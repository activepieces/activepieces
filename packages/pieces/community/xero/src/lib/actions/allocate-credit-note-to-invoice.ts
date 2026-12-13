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

export const xeroAllocateCreditNoteToInvoice = createAction({
  auth: xeroAuth,
  name: 'xero_allocate_credit_note_to_invoice',
  classification: 'WRITE',
  displayName: 'Allocate Credit Note to Invoice',
  description: 'Allocates a credit note to a specific invoice.',
  audience: 'human',
  aiMetadata: {
    description:
      'Apply a specified amount of an existing credit note against a specific invoice in Xero, both referenced by ID. Pick this to offset an outstanding invoice with available credit. Not idempotent: each call records another allocation, so re-running over-allocates; resolve the credit-note and invoice IDs and the remaining credit first.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.allocationEnvelope,
  propertyGroups: [
    {
      key: 'allocation',
      display: 'section',
      label: 'Allocation',
      icon: 'file',
      props: ['tenant_id', 'credit_note_id', 'invoice_id', 'amount', 'date'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    credit_note_id: props.credit_note_id(true),
    invoice_id: props.invoice_id(true),
    amount: Property.Number({
      displayName: 'Amount',
      description: 'How much of the credit to apply.',
      required: true,
      width: 'half',
    }),
    date: Property.ShortText({
      displayName: 'Allocation Date',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-01-31',
      required: false,
      width: 'half',
    }),
  },
  async run(context) {
    const { tenant_id, credit_note_id, invoice_id, amount, date } =
      context.propsValue;

    const url = `https://api.xero.com/api.xro/2.0/CreditNotes/${credit_note_id}/Allocations`;

    const body: Record<string, unknown> = {
      Allocations: [
        {
          Invoice: {
            InvoiceID: invoice_id,
          },
          Amount: amount,
          ...(date ? { Date: date } : {}),
        },
      ],
    };

    const request: HttpRequest = {
      method: HttpMethod.PUT,
      url,
      body,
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


