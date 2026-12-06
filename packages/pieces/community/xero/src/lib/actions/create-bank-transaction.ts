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

export const xeroCreateBankTransaction = createAction({
  auth: xeroAuth,
  name: 'xero_create_bank_transaction',
  classification: 'WRITE',
  displayName: 'Create Bank Transaction',
  description: 'Records a spend or receive money transaction.',
  audience: 'human',
  aiMetadata: {
    description:
      'Record a Spend Money (SPEND) or Receive Money (RECEIVE) bank transaction against one of the organization\'s bank accounts, attributed to a contact with at least one line item (Description, UnitAmount, AccountCode). Pick this for direct money in/out of a bank account, not for paying an invoice (use Create Payment) or moving money between own accounts (use Create Bank Transfer). Not idempotent: each call records another transaction.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.bankTransactionEnvelope,
  props: {
    tenant_id: props.tenant_id,
    type: Property.StaticDropdown({
      displayName: 'Type',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Spend', value: 'SPEND', description: 'Money out', icon: 'send' },
          { label: 'Receive', value: 'RECEIVE', description: 'Money in', icon: 'inbox' },
        ],
      },
      defaultValue: 'SPEND',
    }),
    contact_id: props.contact_dropdown(true),
    bank_account_id: props.bank_account_id(true),
    line_item: Property.Object({
      displayName: 'Line Item',
      description: 'One line as key/value pairs: Description, Quantity, UnitAmount, AccountCode.',
      required: true,
      defaultValue: {
        Description: 'Goods/Services',
        UnitAmount: 0,
        AccountCode: '',
      },
    }),
    date: Property.ShortText({
      displayName: 'Date',
      description: 'Transaction date, YYYY-MM-DD.',
      placeholder: '2026-01-31',
      width: 'half',
      required: false,
    }),
    reference: Property.ShortText({
      displayName: 'Reference',
      description: 'Reference for the transaction.',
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
    is_reconciled: Property.Checkbox({
      displayName: 'Reconciled',
      description: 'Marks the transaction as reconciled.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    {
      key: 'transaction',
      display: 'section',
      label: 'Transaction',
      icon: 'file',
      props: ['tenant_id', 'type', 'bank_account_id', 'contact_id', 'date', 'reference'],
    },
    {
      key: 'line',
      display: 'section',
      label: 'Line Item',
      icon: 'tag',
      props: ['line_item', 'line_amount_types', 'is_reconciled'],
    },
  ],
  async run(context) {
    const {
      tenant_id,
      type,
      contact_id,
      bank_account_id,
      line_item,
      date,
      reference,
      line_amount_types,
      is_reconciled,
    } = context.propsValue;

    const url = 'https://api.xero.com/api.xro/2.0/BankTransactions';

    const payload = {
      BankTransactions: [
        {
          Type: type,
          Contact: { ContactID: contact_id },
          BankAccount: { AccountID: bank_account_id },
          LineItems: [line_item],
          ...(date ? { Date: date } : {}),
          ...(reference ? { Reference: reference } : {}),
          ...(line_amount_types ? { LineAmountTypes: line_amount_types } : {}),
          ...(is_reconciled ? { IsReconciled: true } : {}),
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
