import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getLead = createAction({
  auth: housecallProAuth,
  name: "get_lead",
  classification: 'READ',
  displayName: "Get Lead",
  description: "Gets a lead by ID.",
  audience: 'both',
  aiMetadata: {
    description: "Fetch a single Housecall Pro lead by its lead ID. Read-only and repeatable. Requires a known lead ID.",
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: "Lead ID",
      description: "ID of the lead, e.g. from a Get Leads step.",
      required: true,
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;

    const response = await makeHousecallProRequest(
      auth,
      `/leads/${propsValue['id']}`,
      HttpMethod.GET
    );

    return response.body;
  },
});
