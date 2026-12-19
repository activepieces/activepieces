import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, baseUrl } from "../common";
import { HttpMethod, httpClient } from "@activepieces/pieces-common";

export const addJobAttachment = createAction({
  auth: housecallProAuth,
  name: "add_job_attachment",
  classification: 'WRITE',
  displayName: "Add Job Attachment",
  description: "Uploads a file to a job.",
  audience: 'both',
  aiMetadata: { description: "Upload a file attachment to a Housecall Pro job identified by job ID, sent as multipart form data. Not idempotent: repeated calls add duplicate attachments.", idempotent: false },
  props: {
    job_id: Property.ShortText({
      displayName: "Job ID",
      description: "ID of the job, e.g. from a Get Jobs step.",
      required: true,
    }),
    file: Property.File({
      displayName: "File",
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const { job_id, file } = propsValue;

    const formData = new FormData();
    const blob = new Blob([file.data] as unknown as BlobPart[], { type: "application/octet-stream" });
    formData.append("file", blob, file.filename);

    const response = await httpClient.sendRequest({
      url: `${baseUrl}/jobs/${job_id}/attachments`,
      method: HttpMethod.POST,
      headers: {
        "Authorization": `Token ${auth.secret_text}`,
      },
      body: formData,
    });

    return response.body;
  },
});
