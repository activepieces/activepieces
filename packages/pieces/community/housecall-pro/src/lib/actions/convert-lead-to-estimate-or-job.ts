import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const convertLeadToEstimateOrJob = createAction({
  auth: housecallProAuth,
  name: "convert_lead_to_estimate_or_job",
  classification: 'WRITE',
  displayName: "Convert Lead to Estimate or Job",
  description: "Turns a lead into an estimate or job.",
  audience: 'both',
  aiMetadata: { description: "Convert an existing Housecall Pro lead (by lead ID) into either an estimate or a job, selected via the type field ('estimate' or 'job'). Not idempotent: each call performs a fresh conversion that creates a new estimate or job record.", idempotent: false },
  props: {
    id: Property.ShortText({
      displayName: "Lead ID",
      description: "ID of the lead, e.g. from a Get Leads step.",
      required: true,
    }),
    type: Property.ShortText({
      displayName: "Convert To",
      description: "Enter estimate or job.",
      placeholder: "estimate",
      required: true,
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;

    const bodyData: Record<string, any> = {
      type: propsValue['type'],
    };

    const response = await makeHousecallProRequest(
      auth,
      `/leads/${propsValue['id']}/convert`,
      HttpMethod.POST,
      bodyData
    );

    return response.body;
  },
});
