import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { XERO_URLS, xeroApi, xeroInput } from '../common/client';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroSearchBankTransactions = createAction({
  auth: xeroAuth,
  name: 'xero_search_bank_transactions',
  classification: 'SEARCH',
  displayName: 'Search Bank Transactions',
  description: 'Searches spend and receive money transactions, one page at a time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Searches bank transactions (spend money, receive money, overpayments, prepayments, transfers) filtered by type, status, bank account ID, contact ID, reconciled flag or date range, newest first; returns one page with a hasMore flag. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.bankTransactionsPage,
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['tenant_id', 'type', 'status', 'bank_account_id', 'contact_id', 'is_reconciled'],
    },
    {
      key: 'dates',
      display: 'section',
      label: 'Dates',
      icon: 'calendar',
      props: ['date_from', 'date_to'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['page', 'page_size'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    type: Property.StaticDropdown({
      displayName: 'Type',
      required: false,
      options: {
        options: [
          { label: 'Receive Money', value: 'RECEIVE' },
          { label: 'Spend Money', value: 'SPEND' },
          { label: 'Receive Overpayment', value: 'RECEIVE-OVERPAYMENT' },
          { label: 'Spend Overpayment', value: 'SPEND-OVERPAYMENT' },
          { label: 'Receive Prepayment', value: 'RECEIVE-PREPAYMENT' },
          { label: 'Spend Prepayment', value: 'SPEND-PREPAYMENT' },
          { label: 'Receive Transfer', value: 'RECEIVE-TRANSFER' },
          { label: 'Spend Transfer', value: 'SPEND-TRANSFER' },
        ],
      },
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: { options: [{ label: 'Authorised', value: 'AUTHORISED' }, { label: 'Deleted', value: 'DELETED' }] },
    }),
    bank_account_id: Property.ShortText({ displayName: 'Bank Account ID', description: "The bank account's Xero AccountID, from List Accounts.", required: false }),
    contact_id: Property.ShortText({ displayName: 'Contact ID', description: "The contact's Xero ContactID, from Find Contact.", required: false }),
    is_reconciled: Property.StaticDropdown({
      displayName: 'Reconciled',
      description: 'Empty: both.',
      required: false,
      options: { options: [{ label: 'Reconciled only', value: 'true' }, { label: 'Unreconciled only', value: 'false' }] },
    }),
    date_from: Property.ShortText({ displayName: 'Date From', description: 'Format YYYY-MM-DD.', placeholder: '2026-01-31', required: false, width: 'half' }),
    date_to: Property.ShortText({ displayName: 'Date To', description: 'Format YYYY-MM-DD.', placeholder: '2026-01-31', required: false, width: 'half' }),
    page: Property.Number({ displayName: 'Page', description: 'Page number, starting at 1.', required: false, defaultValue: 1, width: 'half' }),
    page_size: Property.Number({ displayName: 'Page Size', description: 'Results per page, 1 to 100.', required: false, defaultValue: 100, width: 'half' }),
  },
  async run(context) {
    const { tenant_id, type, status, bank_account_id, contact_id, is_reconciled, date_from, date_to, page, page_size } = context.propsValue;
    const paging = xeroInput.pageParams({ page, pageSize: page_size, maxPageSize: 100 });
    const from = xeroInput.parseDateInput({ value: date_from, field: 'Date From' });
    const to = xeroInput.parseDateInput({ value: date_to, field: 'Date To' });
    const bankAccountId = xeroInput.trimmedOrUndefined({ value: bank_account_id });
    const contactId = xeroInput.trimmedOrUndefined({ value: contact_id });
    const where = [
      ...(type ? [`Type==${xeroInput.whereString({ value: type })}`] : []),
      ...(status ? [`Status==${xeroInput.whereString({ value: status })}`] : []),
      ...(bankAccountId ? [`BankAccount.AccountID==${xeroInput.whereGuid({ value: bankAccountId, field: 'Bank Account ID' })}`] : []),
      ...(contactId ? [`Contact.ContactID==${xeroInput.whereGuid({ value: contactId, field: 'Contact ID' })}`] : []),
      ...(is_reconciled === 'true' || is_reconciled === 'false' ? [`IsReconciled==${is_reconciled}`] : []),
      ...(from ? [`Date>=${xeroInput.whereDate({ value: from })}`] : []),
      ...(to ? [`Date<=${xeroInput.whereDate({ value: to })}`] : []),
    ];
    const body = await xeroApi.request<unknown>({
      accessToken: context.auth.access_token,
      tenantId: tenant_id,
      method: HttpMethod.GET,
      url: `${XERO_URLS.api}/BankTransactions`,
      queryParams: {
        page: String(paging.page),
        pageSize: String(paging.pageSize),
        order: 'Date DESC',
        unitdp: '4',
        ...(where.length > 0 ? { where: where.join(' AND ') } : {}),
      },
      operation: 'search bank transactions',
    });
    return xeroApi.pageResult({ body, key: 'BankTransactions', ...paging });
  },
});
