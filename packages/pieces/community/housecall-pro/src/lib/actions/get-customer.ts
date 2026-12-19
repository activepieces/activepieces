import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getCustomer = createAction({
  auth: housecallProAuth,
  name: "get_customer",
  classification: 'READ',
  displayName: "Get Customer",
  description: "Gets a customer by ID.",
  audience: 'both',
  aiMetadata: {
    description: "Fetch one Housecall Pro customer by its customer ID, optionally expanding attachments and do-not-service status. Read-only and repeatable. Requires a known customer ID; it does not search by name or email.",
    idempotent: true,
  },
  props: {
    customer_id: Property.ShortText({
      displayName: "Customer ID",
      description: "ID of the customer, e.g. from a Get Customers step.",
      required: true,
    }),
    expand: Property.StaticMultiSelectDropdown({
      displayName: "Include Related Data",
      description: "Extra data to add to the response.",
      required: false,
      options: {
        options: [
          { label: "Attachments", value: "attachments" },
          { label: "Do Not Service", value: "do_not_service" },
        ],
      },
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;

    const queryParams: Record<string, string> = {};

    if (propsValue.expand && propsValue.expand.length > 0) {
      queryParams["expand"] = propsValue.expand.join(",");
    }

    const response = await makeHousecallProRequest(
      auth,
      `/customers/${propsValue.customer_id}`,
      HttpMethod.GET,
      undefined,
      queryParams
    );

    return response.body;
  },
});

