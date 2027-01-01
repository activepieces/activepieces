import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { nexapilotAuth } from '../auth';
import { nexapilotRequest } from '../common/client';

export const listInvoicesAction = createAction({
  auth: nexapilotAuth,
  name: 'nexapilot_list_invoices',
  displayName: 'List Invoices',
  description:
    'List invoices with paid totals, remaining balances, days overdue, and computed status.',
  props: {
    status: Property.StaticDropdown({
      displayName: 'Status Filter',
      required: false,
      options: {
        options: [
          { label: 'Overdue', value: 'overdue' },
          { label: 'Open', value: 'open' },
          { label: 'Partial', value: 'partial' },
          { label: 'Paid', value: 'paid' },
          { label: 'Cancelled', value: 'cancelled' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of records (1–1000).',
      required: false,
      defaultValue: 100,
    }),
  },
  async run(context) {
    const { status, limit } = context.propsValue;
    const queryParams: Record<string, string> = {};
    if (status) queryParams['status'] = status;
    if (limit) queryParams['limit'] = String(Math.max(1, Math.min(1000, Math.trunc(limit))));
    return nexapilotRequest({
      apiKey: context.auth,
      method: HttpMethod.GET,
      path: '/v1/invoices',
      queryParams,
    });
  },
});
