import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const lockJobs = createAction({
  auth: housecallProAuth,
  name: "lock_jobs",
  classification: 'WRITE',
  displayName: "Lock Jobs",
  description: "Locks completed or scheduled jobs in a time range.",
  audience: 'both',
  aiMetadata: { description: "Bulk-lock all completed or scheduled Housecall Pro jobs falling within a start/end datetime range, preventing further edits to them. Effectively idempotent: re-running the same range re-locks already-locked jobs with no additional effect. Acts on every matching job in the window, not a single job.", idempotent: true },
  props: {
    warning: Property.MarkDown({
      value: "Locks every completed or scheduled job in this time range.",
      variant: MarkdownVariant.WARNING,
    }),
    starting_at: Property.DateTime({
      displayName: "Start",
      required: true,
    }),
    ending_at: Property.DateTime({
      displayName: "End",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      starting_at: propsValue['starting_at'],
      ending_at: propsValue['ending_at'],
    };

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/lock`,
      HttpMethod.POST,
      body
    );

    return response.body;
  },
});
