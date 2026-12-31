import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const bulkUpdateJobInputMaterials = createAction({
  auth: housecallProAuth,
  name: "bulk_update_job_input_materials",
  classification: 'WRITE',
  displayName: "Bulk Update Job Input Materials",
  description: "Updates a job's input materials in one call.",
  audience: 'both',
  aiMetadata: {
    description: "Upsert a job's input materials in bulk for a given job ID. Entries that supply an existing material ID are updated; entries without one are created as new, so omitting IDs on a repeat call will add duplicates rather than no-op.",
    idempotent: false,
  },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    job_input_materials: Property.Array({
      displayName: "Input Materials",
      description: "Materials without an upsert key are added as new.",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      job_input_materials: propsValue['job_input_materials'],
    };

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/job_input_materials/bulk_update`,
      HttpMethod.PUT,
      body
    );

    return response.body;
  },
});
