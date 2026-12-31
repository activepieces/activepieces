import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, baseUrl } from "../common";
import { HttpMethod, httpClient } from "@activepieces/pieces-common";

export const createEstimateOptionAttachment = createAction({
  auth: housecallProAuth,
  name: "create_estimate_option_attachment",
  classification: 'WRITE',
  displayName: "Add Estimate Option Attachment",
  description: "Uploads a file to an estimate option.",
  audience: 'both',
  aiMetadata: {
    description: "Upload a file as an attachment to a specific option of a Housecall Pro estimate, identified by estimate ID and option ID. Not idempotent: each call uploads another attachment, so repeating it creates duplicates.",
    idempotent: false,
  },
  props: {
    estimate_id: Property.ShortText({ displayName: "Estimate ID", description: "ID of the estimate, e.g. from a Get Estimates step.", required: true }),
    option_id: Property.ShortText({ displayName: "Option ID", description: "ID of the estimate option, from Get Estimate with Options included.", required: true }),
    file: Property.File({ displayName: "File", required: true }),
  },
  async run({ auth, propsValue }) {
    const { estimate_id, option_id, file } = propsValue;

    const formData = new FormData();
    const blob = new Blob([file.data] as unknown as BlobPart[], { type: "application/octet-stream" });
    formData.append("file", blob, file.filename);

    const response = await httpClient.sendRequest({
      url: `${baseUrl}/estimates/${estimate_id}/options/${option_id}/attachments`,
      method: HttpMethod.POST,
      headers: {
        "Authorization": `Token ${auth.secret_text}`,
      },
      body: formData,
    });

    return response.body;
  },
});


