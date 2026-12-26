import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const updateJobAppointment = createAction({
  auth: housecallProAuth,
  name: "update_job_appointment",
  classification: 'WRITE',
  displayName: "Update Job Appointment",
  description: "Changes an appointment's times and employees.",
  audience: 'both',
  aiMetadata: { description: "Update an existing appointment on a Housecall Pro job, replacing its start/end times, dispatched-employee list, and optional arrival window. Requires both the job ID and the appointment ID. Idempotent: re-applying the same values yields the same appointment state. Use create-appointment to add a new appointment rather than modify one.", idempotent: true },
  propertyGroups: [
    { key: "target", label: "Appointment", display: "section", icon: "inbox", props: ["job_id", "appointment_id"] },
    { key: "schedule", label: "Schedule", display: "section", icon: "calendar", props: ["info", "start_time", "end_time", "arrival_window_minutes", "dispatched_employees_ids"] },
  ],
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    appointment_id: Property.ShortText({
      displayName: "Appointment ID",
      description: "ID of the appointment, e.g. from a Get Job Appointments step.",
      required: true,
    }),
    info: Property.MarkDown({
      value: "This replaces the appointment's times and employees.",
      variant: MarkdownVariant.INFO,
    }),
    start_time: Property.DateTime({
      displayName: "Start Time",
      width: "half",
      required: true,
    }),
    end_time: Property.DateTime({
      displayName: "End Time",
      width: "half",
      required: true,
    }),
    arrival_window_minutes: Property.Number({
      displayName: "Arrival Window",
      description: "Length of the customer's arrival window, in minutes.",
      required: false,
    }),
    dispatched_employees_ids: Property.Array({
      displayName: "Dispatched Employee IDs",
      description: "IDs of the employees to send to this appointment.",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      start_time: propsValue['start_time'],
      end_time: propsValue['end_time'],
      dispatched_employees_ids: propsValue['dispatched_employees_ids'],
    };

    if (propsValue['arrival_window_minutes'] !== undefined) {
      body['arrival_window_minutes'] = propsValue['arrival_window_minutes'];
    }

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/appointments/${propsValue['appointment_id']}`,
      HttpMethod.PUT,
      body
    );

    return response.body;
  },
});
