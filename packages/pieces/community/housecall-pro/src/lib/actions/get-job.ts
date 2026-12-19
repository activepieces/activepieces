import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getJob = createAction({
  auth: housecallProAuth,
  name: "get_job",
  classification: 'READ',
  displayName: "Get Job",
  description: "Gets a job by ID.",
  audience: 'both',
  aiMetadata: {
    description: "Fetch one Housecall Pro job by its job ID, optionally expanding attachments and/or appointments. Read-only and repeatable. Use when you already have a job ID; to discover jobs by customer, status, or date range use Get Jobs instead.",
    idempotent: true,
  },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    expand: Property.StaticMultiSelectDropdown({
      displayName: "Include Related Data",
      description: "Extra data to add to the response.",
      required: false,
      options: {
        options: [
          { label: "Attachments", value: "attachments" },
          { label: "Appointments", value: "appointments" },
        ],
      },
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;

    const queryParams: Record<string, string> = {};

    if (propsValue['expand'] && propsValue['expand'].length > 0) {
      queryParams['expand'] = propsValue['expand'].join(',');
    }

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}`,
      HttpMethod.GET,
      undefined,
      queryParams
    );

    return response.body;
  },
});

