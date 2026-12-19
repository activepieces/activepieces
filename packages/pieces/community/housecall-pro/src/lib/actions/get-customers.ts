import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getCustomers = createAction({
  auth: housecallProAuth,
  name: 'get_customers',
  classification: 'SEARCH',
  displayName: 'Get Customers',
  description: 'Lists customers, with optional search and filters.',
  audience: 'both',
  aiMetadata: { description: "List Housecall Pro customers with optional full-text search (name, email, mobile, address), location filtering, sorting, and pagination. Read-only and idempotent. Use the q search query to locate a customer by name or contact details before referencing their ID in other actions.", idempotent: true },
  props: {
    page: Property.Number({
      displayName: 'Page',
      required: false,
      defaultValue: 1,
    }),
    page_size: Property.Number({
      displayName: 'Page Size',
      required: false,
      defaultValue: 50,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
    q: Property.ShortText({
      displayName: 'Search',
      description: 'Matches name, email, mobile number or address.',
      required: false,
    }),
    expand: Property.StaticMultiSelectDropdown({
      displayName: 'Include Related Data',
      description: 'Extra data to add to the response.',
      required: false,
      options: {
        options: [
          { label: 'Attachments', value: 'attachments' },
          { label: 'Do Not Service', value: 'do_not_service' },
        ],
      },
      advanced: true,
    }),
    location_ids: Property.Array({
      displayName: 'Location IDs',
      description: 'Only return results from these locations.',
      required: false,
    }),
    sort_by: Property.StaticDropdown({
      displayName: 'Sort By',
      required: false,
      options: {
        options: [
          { label: 'Created At', value: 'created_at' },
          { label: 'Updated At', value: 'updated_at' },
          { label: 'Last Name', value: 'last_name' },
        ],
      },
      width: 'half',
    }),
    sort_direction: Property.StaticDropdown({
      displayName: 'Sort Direction',
      required: false,
      options: {
        options: [
          { label: 'Ascending', value: 'asc' },
          { label: 'Descending', value: 'desc' },
        ],
      },
      width: 'half',
    }),
  },

  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['q', 'location_ids'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['sort_by', 'sort_direction', 'page', 'page_size'] },
  ],
  async run({ auth, propsValue }) {
    const queryParams: Record<string, string> = {
      page: (propsValue.page || 1).toString(),
      page_size: (propsValue.page_size || 50).toString(),
    };

    if (propsValue.q) {
      queryParams['q'] = propsValue.q;
    }

    if (propsValue.expand && propsValue.expand.length > 0) {
      queryParams['expand'] = propsValue.expand.join(',');
    }

    if (propsValue.location_ids && propsValue.location_ids.length > 0) {
      queryParams['location_ids'] = (propsValue.location_ids as string[]).join(',');
    }

    if (propsValue.sort_by) {
      queryParams['sort_by'] = propsValue.sort_by;
    }

    if (propsValue.sort_direction) {
      queryParams['sort_direction'] = propsValue.sort_direction;
    }

    const response = await makeHousecallProRequest(
      auth,
      '/customers',
      HttpMethod.GET,
      undefined,
      queryParams
    );

    return response.body;
  },
});
