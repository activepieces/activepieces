import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, makeClient } from '../../common';
import { CustomerListFilter } from '../../common/models/customer';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'list_customers',
  classification: 'SEARCH',
  displayName: 'Get Customers',
  description: 'Fetches customers from Clockodo',
  audience: 'both',
  outputSchema: clockodoOutputSchemas.customers,
  aiMetadata: { description: 'List Clockodo customers, optionally filtered by active status. Read-only and repeatable. Use to discover customers or resolve a customer ID by name before another call; supply a page number to read one page at a time, or omit it to retrieve all matching customers.', idempotent: true },
  props: {
    active_filter: Property.Checkbox({
      displayName: 'Active Filter',
      description: 'Tick to list only active customers; leave unticked to list active and inactive customers (use Active Filter Status = No for inactive only).',
      required: false,
      defaultValue: true,
    }),
    active_filter_status: clockodoCommon.keepYesNo({
      displayName: 'Active Filter Status',
      description: 'Yes lists only active customers, No only inactive customers; overrides the checkbox above. Keep or empty follows the checkbox.',
    }),
    page: Property.Number({
      displayName: 'Page',
      description: 'Reads only the specified page',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const client = makeClient(auth.props);
    const filter: CustomerListFilter = {
      active: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.active_filter, status: propsValue.active_filter_status, field: 'Active Filter Status' }),
    };
    if (propsValue.page !== undefined && propsValue.page !== null) {
      const res = await client.listCustomers({
        page: propsValue.page,
        filter,
      });
      return {
        ...(res.paging ? { pagination: res.paging } : {}),
        customers: res.items,
      };
    }
    const customers = await client.listAllCustomers(filter);
    return {
      customers,
    };
  },
});
