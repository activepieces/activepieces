import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const deleteJobAppointment = createAction({
  auth: housecallProAuth,
  name: "delete_job_appointment",
  classification: 'DESTRUCTIVE',
  displayName: "Delete Job Appointment",
  description: "Deletes an appointment from a job.",
  audience: 'both',
  aiMetadata: {
    description: "Permanently delete an appointment from a Housecall Pro job, identified by job ID and appointment ID. Idempotent on the target since the appointment ends up gone; a repeat call on an already-deleted appointment simply has no further effect. Destructive and not reversible.",
    idempotent: true,
  },
  props: {
    appointment_id: Property.ShortText({
      displayName: "Appointment ID",
      description: "ID of the appointment, e.g. from a Get Job Appointments step.",
      required: true,
    }),
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/appointments/${propsValue['appointment_id']}`,
      HttpMethod.DELETE
    );

    return response.body;
  },
});
