import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const createEstimateOptionLink = createAction({
  auth: housecallProAuth,
  name: "create_estimate_option_link",
  classification: 'WRITE',
  displayName: "Add Estimate Option Link",
  description: "Adds a link to an estimate option.",
  audience: 'both',
  aiMetadata: { description: "Attach a titled hyperlink (title + URL) to a specific option within a Housecall Pro estimate, identified by estimate ID and option ID. Not idempotent: repeated calls add duplicate links to the option.", idempotent: false },
  props: {
    estimate_id: Property.ShortText({ displayName: "Estimate ID", description: "ID of the estimate, e.g. from a Get Estimates step.", required: true }),
    option_id: Property.ShortText({ displayName: "Option ID", description: "ID of the estimate option, from Get Estimate with Options included.", required: true }),
    title: Property.ShortText({ displayName: "Title", required: true }),
    url: Property.ShortText({ displayName: "URL", placeholder: "https://example.com", required: true }),
  },
  async run({ auth, propsValue }) {
    const body = { title: propsValue['title'], url: propsValue['url'] };
    const response = await makeHousecallProRequest(
      auth,
      `/estimates/${propsValue['estimate_id']}/options/${propsValue['option_id']}/links`,
      HttpMethod.POST,
      body
    );
    return response.body;
  },
});


