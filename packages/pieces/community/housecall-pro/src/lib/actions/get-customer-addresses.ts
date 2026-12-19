import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getCustomerAddresses = createAction({
  auth: housecallProAuth,
  name: "get_customer_addresses",
  classification: 'SEARCH',
  displayName: "Get Customer Addresses",
  description: "Lists a customer's addresses.",
  audience: 'both',
  aiMetadata: {
    description: "List all addresses belonging to a given Housecall Pro customer, with pagination and sorting by created/updated time. Read-only and repeatable. Requires a known customer ID.",
    idempotent: true,
  },
  props: {
    customer_id: Property.ShortText({
      displayName: "Customer ID",
      description: "ID of the customer, e.g. from a Get Customers step.",
      required: true,
    }),
    page: Property.Number({
      displayName: "Page",
      required: false,
      defaultValue: 1,
      width: "half",
    }),
    page_size: Property.Number({
      displayName: "Page Size",
      required: false,
      defaultValue: 50,
      width: "half",
    }),
    sort_by: Property.StaticDropdown({
      displayName: "Sort By",
      required: false,
      options: {
        options: [
          { label: "Created At", value: "created_at" },
          { label: "Updated At", value: "updated_at" },
        ],
      },
      width: "half",
    }),
    sort_direction: Property.StaticDropdown({
      displayName: "Sort Direction",
      required: false,
      options: {
        options: [
          { label: "Ascending", value: "asc" },
          { label: "Descending", value: "desc" },
        ],
      },
      width: "half",
    }),
  },
  propertyGroups: [
    { key: "customer", display: "section", label: "Customer", icon: "users", props: ["customer_id"] },
    { key: "results", display: "section", label: "Results", icon: "sliders", props: ["sort_by", "sort_direction", "page", "page_size"] },
  ],
  async run(context) {
    const { auth, propsValue } = context;

    const queryParams: Record<string, string> = {
      page: String(propsValue.page || 1),
      page_size: String(propsValue.page_size || 50),
    };

    if (propsValue.sort_by) {
      queryParams["sort_by"] = propsValue.sort_by;
    }
    if (propsValue.sort_direction) {
      queryParams["sort_direction"] = propsValue.sort_direction;
    }

    const response = await makeHousecallProRequest(
      auth,
      `/customers/${propsValue.customer_id}/addresses`,
      HttpMethod.GET,
      undefined,
      queryParams
    );

    return response.body;
  },
});

