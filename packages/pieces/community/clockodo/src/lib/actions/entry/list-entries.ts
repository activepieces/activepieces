import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { makeClient, reformatDateTime } from '../../common';
import { BillableType, EntryListFilter } from '../../common/models/entry';
import { clockodoAuth } from '../../auth';

function calculateBillable({
  billable,
  billed,
}: {
  billable?: boolean | null;
  billed?: boolean | null;
}): BillableType | undefined {
  if (billed) {
    return BillableType.BILLED;
  }
  return billable ? BillableType.BILLABLE : undefined;
}

function billableFromStatus(status: string | undefined | null): BillableType | undefined | 'unset' {
  if (status === undefined || status === null || status === '') {
    return 'unset';
  }
  if (status === 'all') {
    return undefined;
  }
  const value = BILLABLE_STATUS_CHOICES[status];
  if (value === undefined) {
    throw new Error(`Billable Status must be one of ${Object.keys(BILLABLE_STATUS_CHOICES).join(', ')}, all; got "${status}".`);
  }
  return value;
}

const BILLABLE_STATUS_CHOICES: Record<string, BillableType> = {
  billable: BillableType.BILLABLE,
  not_billable: BillableType.NOT_BILLABLE,
  billed: BillableType.BILLED,
};

export default createAction({
  auth: clockodoAuth,
  name: 'list_entries',
  classification: 'SEARCH',
  displayName: 'Get Entries',
  description: 'Fetches entries from Clockodo',
  audience: 'both',
  outputSchema: clockodoOutputSchemas.entries,
  aiMetadata: {
    description:
      'Fetches Clockodo time-record entries within a required start/end date range, optionally narrowed by user, customer, project, service, and billable status. Prefer billable_status (all, billable, not_billable, billed); it overrides the billable/billed checkboxes, and leaving both checkboxes unticked applies no billable filter. Use to find or report on entries by time period; supports two modes: leave page empty to retrieve all matching entries across pages, or set a page number to read just that single page. Read-only and idempotent.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'time_range',
      display: 'section',
      label: 'Time range',
      icon: 'calendar',
      props: ['time_since', 'time_until'],
    },
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['user_id_filter', 'customer_id_filter', 'project_id_filter', 'service_id_filter', 'billable_status'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'inbox',
      props: ['enhanced_list'],
    },
  ],
  props: {
    time_since: Property.DateTime({
      width: 'half',
      displayName: 'Start Date',
      required: true,
    }),
    time_until: Property.DateTime({
      width: 'half',
      displayName: 'End Date',
      description: 'A date without a time ends at 00:00 UTC. Enter the next day to include the whole day.',
      required: true,
    }),
    user_id_filter: Property.Number({
      displayName: 'User ID Filter',
      description: 'From Get Users.',
      required: false,
      width: 'half',
    }),
    customer_id_filter: Property.Number({
      displayName: 'Customer ID Filter',
      description: 'From Get Customers.',
      required: false,
      width: 'half',
    }),
    project_id_filter: Property.Number({
      displayName: 'Project ID Filter',
      description: 'From Get Projects.',
      required: false,
      width: 'half',
    }),
    service_id_filter: Property.Number({
      displayName: 'Service ID Filter',
      description: 'From Get Services.',
      required: false,
      width: 'half',
    }),
    billable_filter: Property.Checkbox({
      displayName: 'Billable',
      description: 'Ticked: billable entries only, if Billable Status is empty.',
      required: false,
      advanced: true,
    }),
    billed_filter: Property.Checkbox({
      displayName: 'Billed',
      description: 'Ticked: billed entries only, if Billable Status is empty.',
      required: false,
      advanced: true,
    }),
    billable_status: Property.StaticDropdown<string, false>({
      displayName: 'Billable Status',
      description: 'Choose All to get entries of every billing state.',
      required: false,
      options: {
        options: [
          { label: 'All', value: 'all' },
          { label: 'Billable', value: 'billable' },
          { label: 'Not billable', value: 'not_billable' },
          { label: 'Billed', value: 'billed' },
        ],
      },
    }),
    enhanced_list: Property.Checkbox({
      displayName: 'Enhanced List',
      description: 'Adds customer, project, service and user names. Uses more rate limit.',
      required: false,
    }),
    page: Property.Number({
      displayName: 'Page',
      description: 'Reads only this page. Empty reads every page.',
      required: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const client = makeClient(auth.props);
    const filter: EntryListFilter = {
      users_id: clockodoRequests.parseOptionalId({ value: propsValue.user_id_filter, field: 'User ID Filter' }),
      customers_id: clockodoRequests.parseOptionalId({ value: propsValue.customer_id_filter, field: 'Customer ID Filter' }),
      projects_id: clockodoRequests.parseOptionalId({ value: propsValue.project_id_filter, field: 'Project ID Filter' }),
      services_id: clockodoRequests.parseOptionalId({ value: propsValue.service_id_filter, field: 'Service ID Filter' }),
      billable: undefined,
    };
    const fromStatus = billableFromStatus(propsValue.billable_status);
    filter.billable =
      fromStatus === 'unset'
        ? calculateBillable({ billable: propsValue.billable_filter, billed: propsValue.billed_filter })
        : fromStatus;
    const time_since = clockodoRequests.requireValue({ value: reformatDateTime(propsValue.time_since), field: 'Start Date' });
    const time_until = clockodoRequests.requireValue({ value: reformatDateTime(propsValue.time_until), field: 'End Date' });
    const enhanced_list = propsValue.enhanced_list ? true : undefined;
    if (propsValue.page !== undefined && propsValue.page !== null) {
      const res = await client.listEntries({
        time_since,
        time_until,
        enhanced_list,
        page: propsValue.page,
        filter,
      });
      return {
        ...(res.paging ? { pagination: res.paging } : {}),
        entries: res.items,
      };
    }
    const entries = await client.listAllEntries({
      time_since,
      time_until,
      filter,
      enhanced_list,
    });
    return {
      entries,
    };
  },
});
