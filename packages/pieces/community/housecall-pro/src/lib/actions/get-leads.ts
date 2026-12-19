import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getLeads = createAction({
  auth: housecallProAuth,
  name: "get_leads",
  classification: 'SEARCH',
  displayName: "Get Leads",
  description: "Lists leads, with optional filters.",
  audience: 'both',
  aiMetadata: { description: "List Housecall Pro leads with filtering by customer, employees, locations, lead source, status, and tags, plus sorting and pagination. Read-only and idempotent. Use to find leads before converting one into an estimate or job.", idempotent: true },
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
    lead_source: Property.ShortText({
      displayName: "Lead Source",
      required: false,
      width: "half",
      placeholder: "Google",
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
    }),
    page_size: Property.Number({
      displayName: "Page Size",
      required: false,
      width: "half",
    }),
    sort_by: Property.ShortText({
      displayName: "Sort By",
      required: false,
      width: "half",
      placeholder: "created_at",
    }),
    sort_direction: Property.ShortText({
      displayName: "Sort Direction",
      required: false,
      width: "half",
      placeholder: "asc or desc",
    }),
    status: Property.ShortText({
      displayName: "Status",
      required: false,
      width: "half",
    }),
    tag_ids: Property.Array({
      displayName: "Tag IDs",
      description: "Only return leads with these tags.",
      required: false,
    }),
  },
  propertyGroups: [
    { key: "filters", display: "section", label: "Filters", icon: "filter", props: ["customer_id", "employee_ids", "location_ids", "tag_ids", "lead_source", "status"] },
    { key: "results", display: "section", label: "Results", icon: "sliders", props: ["sort_by", "sort_direction", "page", "page_size"] },
  ],
  async run(context) {
    const { auth, propsValue } = context;

    const queryParams: Record<string, string | number | undefined> = {};

    if (propsValue['customer_id']) {
      queryParams['customer_id'] = propsValue['customer_id'];
    }
    if (propsValue['employee_ids'] && propsValue['employee_ids'].length > 0) {
      queryParams['employee_ids'] = (propsValue['employee_ids'] as string[]).join(',');
    }
    if (propsValue['lead_source']) {
      queryParams['lead_source'] = propsValue['lead_source'];
    }
    if (propsValue['location_ids'] && propsValue['location_ids'].length > 0) {
      queryParams['location_ids'] = (propsValue['location_ids'] as string[]).join(',');
    }
    if (propsValue['page'] !== undefined) {
      queryParams['page'] = propsValue['page'];
    }
    if (propsValue['page_size'] !== undefined) {
      queryParams['page_size'] = propsValue['page_size'];
    }
    if (propsValue['sort_by']) {
      queryParams['sort_by'] = propsValue['sort_by'];
    }
    if (propsValue['sort_direction']) {
      queryParams['sort_direction'] = propsValue['sort_direction'];
    }
    if (propsValue['status']) {
      queryParams['status'] = propsValue['status'];
    }
    if (propsValue['tag_ids'] && propsValue['tag_ids'].length > 0) {
      queryParams['tag_ids'] = (propsValue['tag_ids'] as string[]).join(',');
    }

    const response = await makeHousecallProRequest(
      auth,
      '/leads',
      HttpMethod.GET,
      undefined,
      queryParams as Record<string, string>
    );

    return response.body;
  },
});
