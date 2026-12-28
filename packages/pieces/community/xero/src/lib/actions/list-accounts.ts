import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { XERO_URLS, xeroApi, xeroInput } from '../common/client';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroListAccounts = createAction({
  auth: xeroAuth,
  name: 'xero_list_accounts',
  classification: 'SEARCH',
  displayName: 'List Accounts',
  description: 'Lists the chart of accounts, with optional filters.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists accounts from the chart of accounts with their code, name, type, class, tax type and whether payments are enabled, optionally filtered by type (e.g. BANK, REVENUE, EXPENSE), class or status. Use it to find the AccountCode for line items or the bank account for payments. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.accounts,
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['tenant_id', 'type', 'account_class', 'status'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    type: Property.StaticDropdown({
      displayName: 'Type',
      description: 'Empty: all.',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Bank', value: 'BANK' },
          { label: 'Current Asset', value: 'CURRENT' },
          { label: 'Current Liability', value: 'CURRLIAB' },
          { label: 'Depreciation', value: 'DEPRECIATN' },
          { label: 'Direct Costs', value: 'DIRECTCOSTS' },
          { label: 'Equity', value: 'EQUITY' },
          { label: 'Expense', value: 'EXPENSE' },
          { label: 'Fixed Asset', value: 'FIXED' },
          { label: 'Inventory', value: 'INVENTORY' },
          { label: 'Liability', value: 'LIABILITY' },
          { label: 'Non-current Asset', value: 'NONCURRENT' },
          { label: 'Other Income', value: 'OTHERINCOME' },
          { label: 'Overheads', value: 'OVERHEADS' },
          { label: 'Prepayment', value: 'PREPAYMENT' },
          { label: 'Revenue', value: 'REVENUE' },
          { label: 'Sales', value: 'SALES' },
          { label: 'Term Liability', value: 'TERMLIAB' },
        ],
      },
    }),
    account_class: Property.StaticDropdown({
      displayName: 'Class',
      description: 'Empty: all.',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Asset', value: 'ASSET' },
          { label: 'Equity', value: 'EQUITY' },
          { label: 'Expense', value: 'EXPENSE' },
          { label: 'Liability', value: 'LIABILITY' },
          { label: 'Revenue', value: 'REVENUE' },
        ],
      },
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Empty: all.',
      required: false,
      defaultValue: 'ACTIVE',
      options: { options: [{ label: 'Active', value: 'ACTIVE' }, { label: 'Archived', value: 'ARCHIVED' }] },
    }),
    payments_enabled_only: Property.Checkbox({
      displayName: 'Payment Accounts Only',
      description: 'Only accounts that can receive payments.',
      required: false,
      advanced: true,
      defaultValue: false,
    }),
  },
  async run(context) {
    const { tenant_id, type, account_class, status, payments_enabled_only } = context.propsValue;
    const where = [
      ...(type ? [`Type==${xeroInput.whereString({ value: type })}`] : []),
      ...(account_class ? [`Class==${xeroInput.whereString({ value: account_class })}`] : []),
      ...(status ? [`Status==${xeroInput.whereString({ value: status })}`] : []),
    ];
    const body = await xeroApi.request<unknown>({
      accessToken: context.auth.access_token,
      tenantId: tenant_id,
      method: HttpMethod.GET,
      url: `${XERO_URLS.api}/Accounts`,
      queryParams: { order: 'Code ASC', ...(where.length > 0 ? { where: where.join(' AND ') } : {}) },
      operation: 'list accounts',
    });
    const accounts = xeroApi.recordsOf({ body, key: 'Accounts' });
    const items = payments_enabled_only
      ? accounts.filter((account) => account['Type'] === 'BANK' || account['EnablePaymentsToAccount'] === true)
      : accounts;
    return { items, count: items.length };
  },
});
