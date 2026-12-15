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

export const xeroCreatePayment = createAction({
  auth: xeroAuth,
  name: 'xero_create_payment',
  classification: 'WRITE',
  displayName: 'Create Payment',
  description: 'Applies a payment to an invoice.',
  audience: 'human',
  aiMetadata: {
    description:
      'Record a payment against an existing Xero invoice (or bill), paid from a specific bank account. Pick this once an invoice exists and you need to settle it for an amount up to the amount due. Not idempotent: each call records another payment, so re-running double-pays; resolve the target invoice and bank account IDs first (separate find/lookup actions).',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.paymentEnvelope,
  props: {
    tenant_id: props.tenant_id,
    invoice_id: props.payable_invoice_id(true),
    account_id: props.bank_account_id(true),
    amount: Property.Number({
      displayName: 'Amount',
      description: 'Up to the amount still due.',
      width: 'half',
      required: true,
    }),
    date: Property.ShortText({
      displayName: 'Payment Date',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-01-31',
      width: 'half',
      required: true,
    }),
    reference: Property.ShortText({
      displayName: 'Reference',
      description: 'Shown on the payment.',
      required: false,
    }),
    is_reconciled: Property.Checkbox({
      displayName: 'Reconciled',
      description: 'Marks the payment as reconciled.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    {
      key: 'invoice',
      display: 'section',
      label: 'Invoice',
      icon: 'file',
      props: ['tenant_id', 'invoice_id'],
    },
    {
      key: 'payment',
      display: 'section',
      label: 'Payment',
      icon: 'send',
      props: ['account_id', 'amount', 'date', 'reference', 'is_reconciled'],
    },
  ],
  async run(context) {
    const { tenant_id, invoice_id, account_id, amount, date, reference, is_reconciled } =
      context.propsValue;

    const url = 'https://api.xero.com/api.xro/2.0/Payments';

    const payload: Record<string, unknown> = {
      Payments: [
        {
          Invoice: { InvoiceID: invoice_id },
          Account: { AccountID: account_id },
          Date: date,
          Amount: amount,
          ...(reference ? { Reference: reference } : {}),
          ...(is_reconciled ? { IsReconciled: true } : {}),
        },
      ],
    };

    const request: HttpRequest = {
      method: HttpMethod.PUT,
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


