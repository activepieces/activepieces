import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const getJobInvoices = createAction({
  auth: housecallProAuth,
  name: "get_job_invoices",
  classification: 'SEARCH',
  displayName: "Get Job Invoices",
  description: "Lists a job's invoices.",
  audience: 'both',
  aiMetadata: { description: 'Read-only: returns the invoices attached to a Housecall Pro job, given a job ID. Use to inspect billing/invoice records for a known job before reading or reconciling them; safe to retry. Requires the job_id; does not create or modify invoices.', idempotent: true },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/invoices`,
      HttpMethod.GET
    );

    return response.body;
  },
});
