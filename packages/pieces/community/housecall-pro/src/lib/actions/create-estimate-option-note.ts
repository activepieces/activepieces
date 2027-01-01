import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const createEstimateOptionNote = createAction({
  auth: housecallProAuth,
  name: "create_estimate_option_note",
  classification: 'WRITE',
  displayName: "Add Estimate Option Note",
  description: "Adds a note to an estimate option.",
  audience: 'both',
  aiMetadata: { description: "Add a free-text note to a specific option within a Housecall Pro estimate, identified by estimate ID and option ID. Not idempotent: repeated calls create additional notes. Use delete-estimate-option-note to remove a note.", idempotent: false },
  props: {
    estimate_id: Property.ShortText({ displayName: "Estimate ID", description: "ID of the estimate, e.g. from a Get Estimates step.", required: true }),
    option_id: Property.ShortText({ displayName: "Option ID", description: "ID of the estimate option, from Get Estimate with Options included.", required: true }),
    content: Property.LongText({ displayName: "Note", required: true }),
  },
  async run({ auth, propsValue }) {
    const response = await makeHousecallProRequest(
      auth,
      `/estimates/${propsValue["estimate_id"]}/options/${propsValue["option_id"]}/notes`,
      HttpMethod.POST,
      { content: propsValue["content"] }
    );
    return response.body;
  },
});


