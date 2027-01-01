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
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['customer_id_filter', 'active_filter', 'active_filter_status'],
    },
  ],
  props: {
    customer_id_filter: Property.Number({
      displayName: 'Customer ID Filter',
      description: 'From Get Customers. Leave empty for all customers.',
      required: false,
    }),
    active_filter: Property.Checkbox({
      displayName: 'Only Active',
      description: 'Untick to include inactive projects.',
      required: false,
      defaultValue: true,
    }),
    active_filter_status: clockodoCommon.keepYesNo({
      displayName: 'Active Filter Status',
      description: 'Yes or No overrides Only Active. No lists only inactive projects.',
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
