import { createAction, Property, MarkdownVariant } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";
import { toApiLineItemKind } from "../common/line-item-kind";

export const updateJobLineItem = createAction({
  auth: housecallProAuth,
  name: "update_job_line_item",
  classification: 'WRITE',
  displayName: "Update Job Line Item",
  description: "Changes a line item on a job.",
  audience: 'both',
  aiMetadata: {
    description: "Update fields on an existing line item of a Housecall Pro job, identified by job ID and line item ID; only supplied fields change. Prices and costs are in cents. Idempotent because it targets a stable line item ID. To add a new line item use Add a line item to a job instead.",
    idempotent: true,
  },
  propertyGroups: [
    { key: "target", display: "section", label: "Line Item to Update", icon: "inbox", props: ["info", "job_id", "id"] },
    { key: "item", display: "section", label: "Details", icon: "text", props: ["name", "description"] },
    { key: "pricing", display: "section", label: "Pricing", icon: "sliders", props: ["unit_price", "unit_cost", "quantity", "taxable"] },
    { key: "type", display: "section", label: "Type", icon: "tag", props: ["kind"] },
  ],
  props: {
    info: Property.MarkDown({
      value: "Empty fields keep their current value; Taxable is always sent.",
      variant: MarkdownVariant.INFO,
    }),
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    id: Property.ShortText({
      displayName: "Line Item ID",
      description: "ID of the line item, e.g. from a Get Job Line Items step.",
      required: true,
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
    name: Property.ShortText({
      displayName: "Name",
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
    description: Property.ShortText({
      displayName: "Description",
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {};

    if (propsValue['service_line_id']) body['service_line_id'] = propsValue['service_line_id'];
    if (propsValue['service_line_type']) body['service_line_type'] = propsValue['service_line_type'];
    if (propsValue['name']) body['name'] = propsValue['name'];
    if (propsValue['unit_price'] !== undefined) body['unit_price'] = propsValue['unit_price'];
    if (propsValue['unit_cost'] !== undefined) body['unit_cost'] = propsValue['unit_cost'];
    if (propsValue['quantity'] !== undefined) body['quantity'] = propsValue['quantity'];
    if (propsValue['kind']) body['kind'] = toApiLineItemKind(propsValue['kind']);
    if (propsValue['taxable'] !== undefined) body['taxable'] = propsValue['taxable'];
    if (propsValue['description']) body['description'] = propsValue['description'];

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/line_items/${propsValue['id']}`,
      HttpMethod.PUT,
      body
    );

    return response.body;
  },
});
