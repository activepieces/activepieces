import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const createJobAppointment = createAction({
  auth: housecallProAuth,
  name: "create_job_appointment",
  classification: 'WRITE',
  displayName: "Create Job Appointment",
  description: "Adds an appointment to a job.",
  audience: 'both',
  aiMetadata: { description: "Add a new appointment to a Housecall Pro job, specifying start/end times, the dispatched-employee list, and an optional arrival window. Not idempotent: repeated calls create duplicate appointments on the job. Use update-appointment to modify an existing appointment instead.", idempotent: false },
  propertyGroups: [
    { key: "appointment", label: "Appointment", display: "section", icon: "calendar", props: ["job_id", "start_time", "end_time", "arrival_window_minutes", "dispatched_employees_ids"] },
  ],
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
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
      `/jobs/${propsValue['job_id']}/appointments`,
      HttpMethod.POST,
      body
    );

    return response.body;
  },
});
