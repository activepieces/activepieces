import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const createCustomerAddress = createAction({
  auth: housecallProAuth,
  name: "create_customer_address",
  classification: 'WRITE',
  displayName: "Create Customer Address",
  description: "Adds an address to a customer.",
  audience: 'both',
  aiMetadata: {
    description: "Add a new address to an existing Housecall Pro customer. Not idempotent: each call creates another address on the customer, so repeating can produce duplicates. Street, city, state, zip, and country are required.",
    idempotent: false,
  },
  props: {
    customer_id: Property.ShortText({
      displayName: "Customer ID",
      description: "ID of the customer, e.g. from a Get Customers step.",
      required: true,
    }),
    street: Property.ShortText({
      displayName: "Street",
      required: true,
      placeholder: "123 Main St",
    }),
    street_line_2: Property.ShortText({
      displayName: "Street Line 2",
      required: false,
      placeholder: "Suite 4",
    }),
    city: Property.ShortText({
      displayName: "City",
      required: true,
      width: "half",
    }),
    state: Property.ShortText({
      displayName: "State",
      required: true,
      width: "half",
    }),
    zip: Property.ShortText({
      displayName: "ZIP Code",
      required: true,
      width: "half",
    }),
    country: Property.ShortText({
      displayName: "Country",
      required: true,
      width: "half",
    }),
    latitude: Property.Number({
      displayName: "Latitude",
      required: false,
      advanced: true,
    }),
    longitude: Property.Number({
      displayName: "Longitude",
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    { key: "customer", display: "section", label: "Customer", icon: "users", props: ["customer_id"] },
    { key: "address", display: "section", label: "Address", icon: "location", props: ["street", "street_line_2", "city", "state", "zip", "country"] },
  ],
  async run(context) {
    const { auth, propsValue } = context;

    const addressData: Record<string, any> = {
      street: propsValue.street,
      city: propsValue.city,
      state: propsValue.state,
      zip: propsValue.zip,
      country: propsValue.country,
    };

    if (propsValue.street_line_2) {
      addressData["street_line_2"] = propsValue.street_line_2;
    }
    if (propsValue.latitude !== undefined) {
      addressData["latitude"] = propsValue.latitude;
    }
    if (propsValue.longitude !== undefined) {
      addressData["longitude"] = propsValue.longitude;
    }

    const response = await makeHousecallProRequest(
      auth,
      `/customers/${propsValue.customer_id}/addresses`,
      HttpMethod.POST,
      addressData
    );

    return response.body;
  },
});

