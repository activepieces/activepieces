import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, makeClient } from '../../common';
import { ProjectListFilter } from '../../common/models/project';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'list_projects',
  classification: 'SEARCH',
  displayName: 'Get Projects',
  description: 'Fetches projects from Clockodo',
  audience: 'both',
  outputSchema: clockodoOutputSchemas.projects,
  aiMetadata: { description: 'List Clockodo projects, optionally filtered by customer ID and active status. Read-only and repeatable. Use to discover projects or resolve a project ID by name before another call; supply a page number to read one page at a time, or omit it to retrieve all matching projects.', idempotent: true },
  props: {
    customer_id_filter: Property.Number({
      displayName: 'Customer ID Filter',
      description: 'Filter projects by their customer',
      required: false,
    }),
    active_filter: Property.Checkbox({
      displayName: 'Active Filter',
      description: 'Tick to list only active projects; leave unticked to list active and inactive projects (use Active Filter Status = No for inactive only).',
      required: false,
      defaultValue: true,
    }),
    active_filter_status: clockodoCommon.keepYesNo({
      displayName: 'Active Filter Status',
      description: 'Yes lists only active projects, No only inactive projects; overrides the checkbox above. Keep or empty follows the checkbox.',
    }),
    page: Property.Number({
      displayName: 'Page',
      description: 'Reads only the specified page',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const client = makeClient(auth.props);
    const filter: ProjectListFilter = {
      customers_id: clockodoRequests.parseOptionalId({ value: propsValue.customer_id_filter, field: 'Customer ID Filter' }),
      active: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.active_filter, status: propsValue.active_filter_status, field: 'Active Filter Status' }),
    };
    if (propsValue.page !== undefined && propsValue.page !== null) {
      const res = await client.listProjects({
        page: propsValue.page,
        filter,
      });
      return {
        ...(res.paging ? { pagination: res.paging } : {}),
        projects: res.items,
      };
    }
    const projects = await client.listAllProjects(filter);
    return {
      projects,
    };
  },
});
