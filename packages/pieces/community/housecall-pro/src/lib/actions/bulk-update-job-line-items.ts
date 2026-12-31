import { createAction, Property, MarkdownVariant } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const bulkUpdateJobLineItems = createAction({
  auth: housecallProAuth,
  name: "bulk_update_job_line_items",
  classification: 'WRITE',
  displayName: "Bulk Update Job Line Items",
  description: "Adds, updates or replaces a job's line items in one call.",
  audience: 'both',
  aiMetadata: { description: "Bulk replace or upsert the line items on a Housecall Pro job in a single call. Line items carrying a stable identifier are upserted in place; those without are added as new, so the result is only idempotent when every item is keyed for upsert. Set append_line_items to add to existing items rather than replacing the set. Use get-job-line-items first to read current items.", idempotent: false },
  props: {
    warning: Property.MarkDown({
      value: "Existing line items are replaced unless Append Line Items is on.",
      variant: MarkdownVariant.WARNING,
    }),
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    line_items: Property.Array({
      displayName: "Line Items",
      description: "Line items without an upsert key are added as new.",
      required: true,
    }),
    append_line_items: Property.Checkbox({
      displayName: "Append Line Items",
      description: "Keep the current line items and add these.",
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      line_items: propsValue['line_items'],
    };

    if (propsValue['append_line_items'] !== undefined) {
      body['append_line_items'] = propsValue['append_line_items'];
    }

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/line_items/bulk_update`,
      HttpMethod.PUT,
      body
    );

    return response.body;
  },
});
