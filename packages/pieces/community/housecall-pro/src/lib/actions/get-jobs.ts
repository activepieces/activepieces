import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getJobs = createAction({
  auth: housecallProAuth,
  name: 'get_jobs',
  classification: 'SEARCH',
  displayName: 'Get Jobs',
  description: 'Lists jobs, with optional filters.',
  audience: 'both',
  aiMetadata: {
    description: 'List or search Housecall Pro jobs with optional filters (customer, employees, locations, scheduled date ranges, work status) plus pagination and sorting. Read-only and repeatable. Use to discover jobs matching criteria; when you already have a single job ID, use Get a Job instead.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'filters', label: 'Filters', display: 'section', icon: 'filter', props: ['customer_id', 'employee_ids', 'location_ids', 'work_status'] },
    { key: 'schedule', label: 'Schedule', display: 'section', icon: 'calendar', props: ['scheduled_start_min', 'scheduled_start_max', 'scheduled_end_min', 'scheduled_end_max'] },
    { key: 'results', label: 'Results', display: 'section', icon: 'sliders', props: ['sort_by', 'sort_direction', 'page', 'page_size'] },
  ],
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      description: 'Only return results for this customer.',
      required: false,
    }),
    employee_ids: Property.Array({
      displayName: 'Employee IDs',
      description: 'Only return results assigned to these employees.',
      required: false,
    }),
    expand: Property.StaticMultiSelectDropdown({
      displayName: 'Include Related Data',
      description: 'Extra data to add to the response.',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Attachments', value: 'attachments' },
          { label: 'Appointments', value: 'appointments' },
        ],
      },
    }),
    location_ids: Property.Array({
      displayName: 'Location IDs',
      description: 'Only return results from these locations.',
      required: false,
    }),
    page: Property.Number({
      displayName: 'Page',
      required: false,
      width: 'half',
      defaultValue: 1,
    }),
    page_size: Property.Number({
      displayName: 'Page Size',
      required: false,
      width: 'half',
      defaultValue: 10,
    }),
    scheduled_start_min: Property.DateTime({
      displayName: 'Starts On or After',
      width: 'half',
      required: false,
    }),
    scheduled_start_max: Property.DateTime({
      displayName: 'Starts On or Before',
      width: 'half',
      required: false,
    }),
    scheduled_end_min: Property.DateTime({
      displayName: 'Ends On or After',
      width: 'half',
      required: false,
    }),
    scheduled_end_max: Property.DateTime({
      displayName: 'Ends On or Before',
      width: 'half',
      required: false,
    }),
    sort_by: Property.StaticDropdown({
      displayName: 'Sort By',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Created At', value: 'created_at' },
          { label: 'Updated At', value: 'updated_at' },
          { label: 'Invoice Number', value: 'invoice_number' },
          { label: 'ID', value: 'id' },
          { label: 'Description', value: 'description' },
          { label: 'Work Status', value: 'work_status' },
        ],
      },
    }),
    sort_direction: Property.StaticDropdown({
      displayName: 'Sort Direction',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Ascending', value: 'asc' },
          { label: 'Descending', value: 'desc' },
        ],
      },
      defaultValue: 'desc',
    }),
    work_status: Property.StaticMultiSelectDropdown({
      displayName: 'Work Status',
      description: 'Empty returns every status.',
      required: false,
      options: {
        options: [
          { label: 'Unscheduled', value: 'unscheduled' },
          { label: 'Scheduled', value: 'scheduled' },
          { label: 'In Progress', value: 'in_progress' },
          { label: 'Completed', value: 'completed' },
          { label: 'Canceled', value: 'canceled' },
        ],
      },
    }),
  },

  async run({ auth, propsValue }) {
    const queryParams: Record<string, string> = {};

    if (propsValue['customer_id']) {
      queryParams['customer_id'] = propsValue['customer_id'];
    }
    if (propsValue['employee_ids'] && propsValue['employee_ids'].length > 0) {
      queryParams['employee_ids'] = (propsValue['employee_ids'] as string[]).join(',');
    }
    if (propsValue['expand'] && propsValue['expand'].length > 0) {
      queryParams['expand'] = propsValue['expand'].join(',');
    }
    if (propsValue['location_ids'] && propsValue['location_ids'].length > 0) {
      queryParams['location_ids'] = (propsValue['location_ids'] as string[]).join(',');
    }
    if (propsValue['page']) {
      queryParams['page'] = propsValue['page'].toString();
    }
    if (propsValue['page_size']) {
      queryParams['page_size'] = propsValue['page_size'].toString();
    }
    if (propsValue['scheduled_start_min']) {
      queryParams['scheduled_start_min'] = propsValue['scheduled_start_min'];
    }
    if (propsValue['scheduled_start_max']) {
      queryParams['scheduled_start_max'] = propsValue['scheduled_start_max'];
    }
    if (propsValue['scheduled_end_min']) {
      queryParams['scheduled_end_min'] = propsValue['scheduled_end_min'];
    }
    if (propsValue['scheduled_end_max']) {
      queryParams['scheduled_end_max'] = propsValue['scheduled_end_max'];
    }
    if (propsValue['sort_by']) {
      queryParams['sort_by'] = propsValue['sort_by'];
    }
    if (propsValue['sort_direction']) {
      queryParams['sort_direction'] = propsValue['sort_direction'];
    }
    if (propsValue['work_status'] && propsValue['work_status'].length > 0) {
      queryParams['work_status'] = (propsValue['work_status'] as string[]).join(',');
    }

    const response = await makeHousecallProRequest(
      auth,
      '/jobs',
      HttpMethod.GET,
      undefined,
      queryParams
    );

    return response.body;
  },
});
