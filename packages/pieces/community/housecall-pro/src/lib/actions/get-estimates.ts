import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getEstimates = createAction({
  auth: housecallProAuth,
  name: "get_estimates",
  classification: 'SEARCH',
  displayName: "Get Estimates",
  description: "Lists estimates, with optional filters.",
  audience: 'both',
  aiMetadata: { description: "List Housecall Pro estimates with filtering (customer, employees, locations, work status, scheduled-time ranges), sorting, and pagination. Read-only and idempotent. Use this to search or browse estimates; use get-estimate-by-id when you already know the estimate's ID.", idempotent: true },
  propertyGroups: [
    { key: "filters", display: "section", label: "Filters", icon: "filter", props: ["customer_id", "employee_ids", "location_ids", "work_status"] },
    { key: "schedule", display: "section", label: "Schedule", icon: "calendar", props: ["scheduled_start_min", "scheduled_start_max", "scheduled_end_min", "scheduled_end_max"] },
    { key: "results", display: "section", label: "Results", icon: "sliders", props: ["sort_by", "sort_direction", "page", "page_size"] },
  ],
  props: {
    customer_id: Property.ShortText({
      displayName: "Customer ID",
      description: "Only return results for this customer.",
      required: false,
    }),
    employee_ids: Property.Array({
      displayName: "Employee IDs",
      description: "Only return results assigned to these employees.",
      required: false,
    }),
    expand: Property.StaticMultiSelectDropdown({
      displayName: "Include Related Data",
      description: "Extra data to add to the response.",
      required: false,
      advanced: true,
      options: {
        options: [
          { label: "Customer", value: "customer" },
          { label: "Address", value: "address" },
          { label: "Assigned Employees", value: "assigned_employees" },
          { label: "Options", value: "options" },
          { label: "Attachments", value: "attachments" },
        ],
      },
    }),
    location_ids: Property.Array({
      displayName: "Location IDs",
      description: "Only return results from these locations.",
      required: false,
    }),
    page: Property.Number({
      displayName: "Page",
      required: false,
      width: "half",
      defaultValue: 1,
    }),
    page_size: Property.Number({
      displayName: "Page Size",
      required: false,
      width: "half",
      defaultValue: 50,
    }),
    scheduled_end_max: Property.DateTime({
      displayName: "Ends On or Before",
      required: false,
      width: "half",
    }),
    scheduled_end_min: Property.DateTime({
      displayName: "Ends On or After",
      required: false,
      width: "half",
    }),
    scheduled_start_max: Property.DateTime({
      displayName: "Starts On or Before",
      required: false,
      width: "half",
    }),
    scheduled_start_min: Property.DateTime({
      displayName: "Starts On or After",
      required: false,
      width: "half",
    }),
    sort_by: Property.StaticDropdown({
      displayName: "Sort By",
      required: false,
      width: "half",
      options: {
        options: [
          { label: "Created At", value: "created_at" },
          { label: "Updated At", value: "updated_at" },
          { label: "ID", value: "id" },
        ],
      },
    }),
    sort_direction: Property.StaticDropdown({
      displayName: "Sort Direction",
      required: false,
      width: "half",
      options: {
        options: [
          { label: "Ascending", value: "asc" },
          { label: "Descending", value: "desc" },
        ],
      },
    }),
    work_status: Property.StaticMultiSelectDropdown({
      displayName: "Work Status",
      description: "Empty returns every status.",
      required: false,
      options: {
        options: [
          { label: "Unscheduled", value: "unscheduled" },
          { label: "Scheduled", value: "scheduled" },
          { label: "In Progress", value: "in_progress" },
          { label: "Completed", value: "completed" },
          { label: "Canceled", value: "canceled" },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const queryParams: Record<string, string> = {};

    if (propsValue.customer_id) {
      queryParams['customer_id'] = String(propsValue.customer_id);
    }
    if (propsValue.scheduled_end_max) {
      queryParams['scheduled_end_max'] = String(propsValue.scheduled_end_max);
    }
    if (propsValue.scheduled_end_min) {
      queryParams['scheduled_end_min'] = String(propsValue.scheduled_end_min);
    }
    if (propsValue.scheduled_start_max) {
      queryParams['scheduled_start_max'] = String(propsValue.scheduled_start_max);
    }
    if (propsValue.scheduled_start_min) {
      queryParams['scheduled_start_min'] = String(propsValue.scheduled_start_min);
    }
    if (propsValue.sort_by) {
      queryParams['sort_by'] = String(propsValue.sort_by);
    }
    if (propsValue.sort_direction) {
      queryParams['sort_direction'] = String(propsValue.sort_direction);
    }
    if (propsValue.employee_ids && propsValue.employee_ids.length) {
      queryParams['employee_ids'] = propsValue.employee_ids.join(",");
    }
    if (propsValue.location_ids && propsValue.location_ids.length) {
      queryParams['location_ids'] = propsValue.location_ids.join(",");
    }
    if (propsValue.expand && propsValue.expand.length) {
      queryParams['expand'] = propsValue.expand.join(",");
    }
    if (propsValue.work_status && propsValue.work_status.length) {
      queryParams['work_status'] = propsValue.work_status.join(",");
    }
    if (propsValue.page) {
      queryParams['page'] = String(propsValue.page);
    }
    if (propsValue.page_size) {
      queryParams['page_size'] = String(propsValue.page_size);
    }

    const response = await makeHousecallProRequest(
      auth,
      "/estimates",
      HttpMethod.GET,
      undefined,
      queryParams
    );

    return response.body;
  },
});


