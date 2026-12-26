import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const deleteJobSchedule = createAction({
  auth: housecallProAuth,
  name: "delete_job_schedule",
  classification: 'DESTRUCTIVE',
  displayName: "Delete Job Schedule",
  description: "Removes the schedule from a job.",
  audience: 'both',
  aiMetadata: { description: "Remove the schedule (start/end times) from a Housecall Pro job by job ID, leaving the job itself intact. Idempotent: deleting an already-unscheduled job's schedule has no further effect.", idempotent: true },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/schedule`,
      HttpMethod.DELETE
    );

    return response.body;
  },
});

