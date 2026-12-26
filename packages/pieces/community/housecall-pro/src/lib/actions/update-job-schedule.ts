import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const updateJobSchedule = createAction({
  auth: housecallProAuth,
  name: "update_job_schedule",
  classification: 'WRITE',
  displayName: "Update Job Schedule",
  description: "Sets a job's schedule.",
  audience: 'both',
  aiMetadata: { description: 'Overwrites the schedule (start time, end time, arrival window, dispatched employees) of an existing Housecall Pro job, identified by job ID. Use to reschedule or re-dispatch a single-appointment job; not idempotent since it mutates the job and can trigger customer/pro notifications on each call. Cannot update multi-day jobs that contain more than one appointment.', idempotent: false },
  propertyGroups: [
    { key: "job", label: "Job", display: "section", icon: "inbox", props: ["job_id"] },
    { key: "schedule", label: "Schedule", display: "section", icon: "calendar", props: ["info", "start_time", "end_time", "arrival_window_in_minutes", "notify", "notify_pro", "dispatched_employees"] },
  ],
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    info: Property.MarkDown({
      value: "Replaces the job's schedule. Multi-day jobs can't be updated here.",
      variant: MarkdownVariant.INFO,
    }),
    start_time: Property.ShortText({
      displayName: "Start Time",
      placeholder: "2026-01-14T09:00",
      width: "half",
      required: true,
    }),
    end_time: Property.ShortText({
      displayName: "End Time",
      placeholder: "2026-01-14T11:00",
      width: "half",
      required: true,
    }),
    arrival_window_in_minutes: Property.Number({
      displayName: "Arrival Window",
      description: "Length of the customer's arrival window, in minutes.",
      required: false,
    }),
    notify: Property.Checkbox({
      displayName: "Notify Customer",
      required: false,
      defaultValue: true,
    }),
    notify_pro: Property.Checkbox({
      displayName: "Notify Pro",
      required: false,
      defaultValue: true,
    }),
    expand: Property.StaticMultiSelectDropdown({
      displayName: "Include Related Data",
      description: "Extra data to add to the response.",
      required: false,
      advanced: true,
      options: {
        options: [
          { label: "Assigned Employees", value: "assigned_employees" },
        ],
      },
    }),
    dispatched_employees: Property.Array({
      displayName: "Dispatched Employees",
      description: "Each item is an object with an employee_id.",
      required: false,
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;

    const scheduleData: Record<string, any> = {
      start_time: propsValue['start_time'],
      end_time: propsValue['end_time'],
    };

    if (propsValue['arrival_window_in_minutes'] !== undefined) {
      scheduleData['arrival_window_in_minutes'] = propsValue['arrival_window_in_minutes'];
    }
    if (propsValue['notify'] !== undefined) {
      scheduleData['notify'] = propsValue['notify'];
    }
    if (propsValue['notify_pro'] !== undefined) {
      scheduleData['notify_pro'] = propsValue['notify_pro'];
    }
    if (propsValue['expand'] && propsValue['expand'].length > 0) {
      scheduleData['expand'] = propsValue['expand'].join(',');
    }
    if (propsValue['dispatched_employees'] && propsValue['dispatched_employees'].length > 0) {
      scheduleData['dispatched_employees'] = propsValue['dispatched_employees'];
    }

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/schedule`,
      HttpMethod.PUT,
      scheduleData
    );

    return response.body;
  },
});

