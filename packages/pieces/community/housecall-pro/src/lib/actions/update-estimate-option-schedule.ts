import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const updateEstimateOptionSchedule = createAction({
  auth: housecallProAuth,
  name: "update_estimate_option_schedule",
  classification: 'WRITE',
  displayName: "Update Estimate Option Schedule",
  description: "Sets the schedule of an estimate option.",
  audience: 'both',
  aiMetadata: {
    description: "Set the schedule (start/end time, arrival window, and dispatched employees) for a specific option of a Housecall Pro estimate, identified by estimate ID and option ID. Idempotent since it overwrites the option's schedule. Can optionally notify the customer and the pro.",
    idempotent: true,
  },
  propertyGroups: [
    { key: "option", display: "section", label: "Estimate Option", icon: "file", props: ["estimate_id", "option_id"] },
    { key: "schedule", display: "section", label: "Schedule", icon: "calendar", props: ["info", "start_time", "end_time", "arrival_window_in_minutes", "notify", "notify_pro", "dispatched_employees"] },
  ],
  props: {
    estimate_id: Property.ShortText({ displayName: "Estimate ID", description: "ID of the estimate, e.g. from a Get Estimates step.", required: true }),
    option_id: Property.ShortText({ displayName: "Option ID", description: "ID of the estimate option, from Get Estimate with Options included.", required: true }),
    info: Property.MarkDown({
      value: "This replaces the option's current schedule.",
      variant: MarkdownVariant.INFO,
    }),
    start_time: Property.DateTime({ displayName: "Start Time", required: true, width: "half" }),
    end_time: Property.DateTime({ displayName: "End Time", required: true, width: "half" }),
    arrival_window_in_minutes: Property.Number({ displayName: "Arrival Window", description: "Length of the customer's arrival window, in minutes.", required: true }),
    notify: Property.Checkbox({ displayName: "Notify Customer", required: true, defaultValue: true }),
    notify_pro: Property.Checkbox({ displayName: "Notify Pro", required: true, defaultValue: true }),
    expand: Property.StaticMultiSelectDropdown({
      displayName: "Include Related Data",
      description: "Extra data to add to the response.",
      required: false,
      advanced: true,
      options: { options: [{ label: "Assigned Employees", value: "assigned_employees" }] },
    }),
    dispatched_employees: Property.Array({
      displayName: "Dispatched Employees",
      required: false,
      description: "Each item is an object with an employee_id. An empty list is not sent.",
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      start_time: propsValue["start_time"],
      end_time: propsValue["end_time"],
    };
    body["arrival_window_in_minutes"] = propsValue["arrival_window_in_minutes"] ?? 0;
    body["notify"] = propsValue["notify"] ?? true;
    body["notify_pro"] = propsValue["notify_pro"] ?? true;
    if (propsValue["expand"] && propsValue["expand"].length) {
      body["expand"] = propsValue["expand"].join(",");
    }
    if (propsValue["dispatched_employees"] && propsValue["dispatched_employees"].length > 0) {
      body["dispatched_employees"] = propsValue["dispatched_employees"];
    }

    const response = await makeHousecallProRequest(
      auth,
      `/estimates/${propsValue["estimate_id"]}/options/${propsValue["option_id"]}/schedule`,
      HttpMethod.PUT,
      body
    );
    return response.body;
  },
});


