import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const dispatchJobToEmployees = createAction({
  auth: housecallProAuth,
  name: "dispatch_job_to_employees",
  classification: 'WRITE',
  displayName: "Dispatch Job to Employees",
  description: "Sends a job to one or more employees.",
  audience: 'both',
  aiMetadata: {
    description: "Dispatch a Housecall Pro job to a set of employees, identified by job ID and an array of employee IDs. The call sets the dispatched employees for the job, so re-sending the same list is idempotent.",
    idempotent: true,
  },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    dispatched_employees: Property.Array({
      displayName: "Dispatched Employees",
      description: "Each item is an object with an employee_id.",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      dispatched_employees: propsValue['dispatched_employees'],
    };

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/dispatch`,
      HttpMethod.PUT,
      body
    );

    return response.body;
  },
});
