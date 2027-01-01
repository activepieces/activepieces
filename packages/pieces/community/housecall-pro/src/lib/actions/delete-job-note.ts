import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const deleteJobNote = createAction({
  auth: housecallProAuth,
  name: "delete_job_note",
  classification: 'DESTRUCTIVE',
  displayName: "Delete Job Note",
  description: "Deletes a note from a job.",
  audience: 'both',
  aiMetadata: { description: "Delete a single note from a Housecall Pro job, identified by job ID and note ID. Idempotent: deleting an already-removed note has no further effect.", idempotent: true },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    note_id: Property.ShortText({
      displayName: "Note ID",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/notes/${propsValue['note_id']}`,
      HttpMethod.DELETE
    );

    return response.body;
  },
});
