import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getJobInputMaterials = createAction({
  auth: housecallProAuth,
  name: "get_job_input_materials",
  classification: 'SEARCH',
  displayName: "Get Job Input Materials",
  description: "Lists a job's input materials.",
  audience: 'both',
  aiMetadata: { description: 'Read-only: lists all input materials recorded on a Housecall Pro job, given a job ID. Use to inspect the materials/line costs logged against a known job; safe to retry. Requires the job_id and does not add or change materials.', idempotent: true },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/job_input_materials`,
      HttpMethod.GET
    );

    return response.body;
  },
});
