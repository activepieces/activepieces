import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const createJobLink = createAction({
  auth: housecallProAuth,
  name: "create_job_link",
  classification: 'WRITE',
  displayName: "Create Job Link",
  description: "Adds a link to a job.",
  audience: 'both',
  aiMetadata: { description: "Attach a titled hyperlink (title + URL) to a Housecall Pro job identified by job ID. Not idempotent: repeated calls add duplicate links to the job.", idempotent: false },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    title: Property.ShortText({
      displayName: "Title",
      required: true,
    }),
    url: Property.ShortText({
      displayName: "URL",
      placeholder: "https://example.com",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      title: propsValue['title'],
      url: propsValue['url'],
    };

    const response = await makeHousecallProRequest(
      auth,
      `/jobs/${propsValue['job_id']}/links`,
      HttpMethod.POST,
      body
    );

    return response.body;
  },
});
