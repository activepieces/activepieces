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

export const xeroCreateBankTransfer = createAction({
  auth: xeroAuth,
  name: 'xero_create_bank_transfer',
  classification: 'WRITE',
  displayName: 'Create Bank Transfer',
  description: 'Transfers money between two bank accounts in Xero.',
  audience: 'both',
  aiMetadata: {
    description:
      'Record a transfer of money between two of the organization\'s own Xero bank accounts (the two account currencies must match). Pick this for internal account-to-account movements, not for paying invoices (use Create Payment). Not idempotent: each call records another transfer, so re-running duplicates it.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.bankTransferEnvelope,
  props: {
    tenant_id: props.tenant_id,
    from_bank_account_id: props.bank_account_id(true, { displayName: 'From Bank Account', description: 'The bank account the money leaves.' }),
    to_bank_account_id: props.bank_account_id(true, { displayName: 'To Bank Account', description: 'The bank account the money arrives in.' }),
    amount: Property.Number({
      displayName: 'Amount',
      description: 'Amount to transfer. Currencies must match between accounts.',
      width: 'half',
      required: true,
    }),
    date: Property.ShortText({
      displayName: 'Transfer Date',
      description: 'YYYY-MM-DD. Defaults to today.',
      placeholder: '2026-01-31',
      width: 'half',
      required: false,
    }),
    reference: Property.ShortText({
      displayName: 'Reference',
      description: 'Reference for the transfer.',
      required: false,
    }),
    from_is_reconciled: Property.Checkbox({
      displayName: 'Reconcile From',
      description: 'Marks the money out as reconciled.',
      required: false,
      defaultValue: false,
    }),
    to_is_reconciled: Property.Checkbox({
      displayName: 'Reconcile To',
      description: 'Marks the money in as reconciled.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    {
      key: 'accounts',
      display: 'section',
      label: 'Accounts',
      icon: 'inbox',
      props: ['tenant_id', 'from_bank_account_id', 'to_bank_account_id'],
    },
    {
      key: 'transfer',
      display: 'section',
      label: 'Transfer',
      icon: 'send',
      props: ['amount', 'date', 'reference', 'from_is_reconciled', 'to_is_reconciled'],
    },
  ],
  async run(context) {
    const {
      tenant_id,
      from_bank_account_id,
      to_bank_account_id,
      amount,
      date,
      reference,
      from_is_reconciled,
      to_is_reconciled,
    } = context.propsValue;

    const url = 'https://api.xero.com/api.xro/2.0/BankTransfers';

    const payload: Record<string, unknown> = {
      BankTransfers: [
        {
          FromBankAccount: { AccountID: from_bank_account_id },
          ToBankAccount: { AccountID: to_bank_account_id },
          Amount: amount,
          ...(date ? { Date: date } : {}),
          ...(reference ? { Reference: reference } : {}),
          ...(from_is_reconciled ? { FromIsReconciled: true } : {}),
          ...(to_is_reconciled ? { ToIsReconciled: true } : {}),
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


