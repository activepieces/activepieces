import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const lockJob = createAction({
  auth: housecallProAuth,
  name: "lock_job",
  classification: 'WRITE',
  displayName: "Lock Job",
  description: "Locks a job in Housecall Pro.",
  audience: 'both',
  aiMetadata: {
    description: "Lock a Housecall Pro job by its job ID, preventing further edits. Targets a stable job ID, so re-running on an already-locked job is harmless.",
    idempotent: true,
  },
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
      `/jobs/${propsValue['job_id']}/lock`,
      HttpMethod.POST
    );

    return response.body;
  },
});
