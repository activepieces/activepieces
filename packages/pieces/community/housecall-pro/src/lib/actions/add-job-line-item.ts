import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";
import { toApiLineItemKind } from "../common/line-item-kind";

export const addJobLineItem = createAction({
  auth: housecallProAuth,
  name: "add_job_line_item",
  classification: 'WRITE',
  displayName: "Add Job Line Item",
  description: "Adds a line item to a job.",
  audience: 'both',
  aiMetadata: {
    description: "Append a single line item (name plus optional price, cost, quantity, kind, and tax settings) to a Housecall Pro job. Prices and costs are in cents. Not idempotent: each call adds another line item, so repeating it creates duplicates. This endpoint is rate limited. To change an existing line item use Update a single line item for a job.",
    idempotent: false,
  },
  propertyGroups: [
    { key: "item", display: "section", label: "Line Item", icon: "text", props: ["job_id", "name", "description"] },
    { key: "pricing", display: "section", label: "Pricing", icon: "sliders", props: ["unit_price", "unit_cost", "quantity", "taxable"] },
    { key: "type", display: "section", label: "Type", icon: "tag", props: ["kind", "tax_surcharge_type"] },
  ],
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    name: Property.ShortText({
      displayName: "Name",
      required: true,
    }),
    description: Property.ShortText({
      displayName: "Description",
      required: false,
    }),
    unit_price: Property.Number({
      displayName: "Unit Price",
      description: "Price per unit in cents: 5000 is $50.",
      required: false,
      width: "half",
    }),
    unit_cost: Property.Number({
      displayName: "Unit Cost",
      description: "Your cost per unit in cents.",
      required: false,
      width: "half",
    }),
    quantity: Property.Number({
      displayName: "Quantity",
      description: "Up to 2 decimals",
      required: false,
      width: "half",
    }),
    tax_surcharge_type: Property.StaticDropdown({
      displayName: "Tax or Surcharge Type",
      required: false,
      options: {
        options: [
          { label: "Material", value: "material" },
          { label: "Labor", value: "labor" },
          { label: "Flat Quantity", value: "flat_quantity" },
          { label: "Fixed Discount", value: "fixed_discount" },
          { label: "Percent Discount", value: "percent_discount" },
        ],
      },
    }),
    kind: Property.StaticDropdown({
      displayName: "Kind",
      description: "Flat Quantity is not in Housecall Pro's API docs and may be refused.",
      required: false,
      options: {
        options: [
          { label: "Material", value: "material" },
          { label: "Labor", value: "labor" },
          { label: "Flat Quantity", value: "flat_quantity" },
          { label: "Fixed Discount", value: "fixed_discount" },
          { label: "Percent Discount", value: "percent_discount" },
        ],
      },
    }),
    taxable: Property.Checkbox({
      displayName: "Taxable",
      required: false,
      width: "half",
    }),
    service_line_id: Property.ShortText({
      displayName: "Service Line ID",
      required: false,
      advanced: true,
    }),
    service_line_type: Property.StaticDropdown({
      displayName: "Service Line Type",
      required: false,
      advanced: true,
      options: {
        options: [
          { label: "Custom Place", value: "custom_place" },
          { label: "Organization", value: "organization" },
          { label: "PriceBook Material", value: "pricebok_material" },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      name: propsValue['name'],
    };

    if (propsValue['description']) body['description'] = propsValue['description'];
    if (propsValue['unit_price'] !== undefined) body['unit_price'] = propsValue['unit_price'];
    if (propsValue['unit_cost'] !== undefined) body['unit_cost'] = propsValue['unit_cost'];
    if (propsValue['quantity'] !== undefined) body['quantity'] = propsValue['quantity'];
    if (propsValue['tax_surcharge_type']) body['tax_surcharge_type'] = propsValue['tax_surcharge_type'];
    if (propsValue['kind']) body['kind'] = toApiLineItemKind(propsValue['kind']);
    if (propsValue['taxable'] !== undefined) body['taxable'] = propsValue['taxable'];
    if (propsValue['service_line_id']) body['service_line_id'] = propsValue['service_line_id'];
    if (propsValue['service_line_type']) body['service_line_type'] = propsValue['service_line_type'];

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/line_items`,
      HttpMethod.POST,
      body
    );

    return response.body;
  },
});
