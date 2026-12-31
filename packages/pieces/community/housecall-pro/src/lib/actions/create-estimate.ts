import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const createEstimate = createAction({
  auth: housecallProAuth,
  name: "create_estimate",
  classification: 'WRITE',
  displayName: "Create Estimate",
  description: "Creates an estimate, optionally with options and a schedule.",
  audience: 'both',
  aiMetadata: { description: "Create a new Housecall Pro estimate, optionally attaching it to an existing customer, address, schedule, and one or more priced options. Not idempotent: each call creates a separate estimate even with identical inputs unless you supply your own unique estimate_number. Use the dedicated address/schedule/estimate-fields objects when known; the additional_fields object merges raw fields into the request body for anything not surfaced as a prop.", idempotent: false },
  propertyGroups: [
    { key: "estimate", display: "section", label: "Estimate", icon: "text", props: ["estimate_number", "message"] },
    { key: "customer", display: "section", label: "Customer", icon: "users", props: ["customer_id", "assigned_employee_ids"] },
    { key: "address_card", display: "section", label: "Address", icon: "location", props: ["info", "address_id", "address"] },
    { key: "details", display: "section", label: "Schedule and Options", icon: "calendar", props: ["schedule", "estimate_fields", "options"] },
  ],
  props: {
    estimate_number: Property.Number({
      displayName: "Estimate Number",
      required: false,
      description: "Leave empty to number it automatically.",
    }),
    message: Property.ShortText({
      displayName: "Note",
      required: false,
    }),
    customer_id: Property.ShortText({
      displayName: "Customer ID",
      description: "ID of the customer, e.g. from a Get Customers step.",
      required: false,
    }),
    assigned_employee_ids: Property.Array({
      displayName: "Assigned Employee IDs",
      description: "IDs of the employees to assign.",
      required: false,
    }),
    info: Property.MarkDown({
      value: "Use an existing address ID, or describe a new address.",
      variant: MarkdownVariant.INFO,
    }),
    address_id: Property.ShortText({
      displayName: "Address ID",
      description: "ID of the address, e.g. from a Get Customer Addresses step.",
      required: false,
    }),
    address: Property.Json({
      displayName: "Address",
      required: false,
      description: "Object with street, street_line_2, city, state and zip.",
    }),
    schedule: Property.Json({
      displayName: "Schedule",
      required: false,
      description: "Object with start_time, end_time, arrival_window_in_minutes and notify_customer.",
    }),
    estimate_fields: Property.Json({
      displayName: "Estimate Fields",
      required: false,
      description: "Object with job_type_id and business_unit_id.",
    }),
    options: Property.Array({
      displayName: "Options",
      required: false,
      description: "Each item is an estimate option object.",
    }),
    additional_fields: Property.Json({
      displayName: "Additional Fields",
      required: false,
      advanced: true,
      description: "Raw fields merged into the request body.",
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {};

    if (propsValue["estimate_number"] !== undefined)
      body["estimate_number"] = propsValue["estimate_number"];
    if (propsValue["message"]) body["note"] = { message: propsValue["message"] };
    if (propsValue["customer_id"]) body["customer_id"] = propsValue["customer_id"];
    if (propsValue["assigned_employee_ids"]) body["assigned_employee_ids"] = propsValue["assigned_employee_ids"];
    if (propsValue["address_id"]) body["address_id"] = propsValue["address_id"];
    if (propsValue["address"]) body["address"] = propsValue["address"];
    if (propsValue["schedule"]) body["schedule"] = propsValue["schedule"];
    if (propsValue["estimate_fields"]) body["estimate_fields"] = propsValue["estimate_fields"];
    if (propsValue["options"]) body["options"] = propsValue["options"];
    if (propsValue["additional_fields"]) Object.assign(body, propsValue["additional_fields"]);

    const response = await makeHousecallProRequest(
      auth,
      "/estimates",
      HttpMethod.POST,
      body
    );

    return response.body;
  },
});


