import { gristAuth } from '../..';
import { createAction, Property } from '@activepieces/pieces-framework';
import { commonProps } from '../common/props';
import FormData from 'form-data';
import { HttpMethod } from '@activepieces/pieces-common';
import { GristAPIClient } from '../common/helpers';
import { gristUploadAttachmentOutputSchema } from '../output-schemas';

export const gristUploadAttachmentsToDocumnetAction = createAction({
  auth: gristAuth,
  name: 'grist-upload-attachments-to-document',
  outputSchema: gristUploadAttachmentOutputSchema,
  classification: 'WRITE',
  displayName: 'Upload Attachment to Document',
  description: 'Uploads a file to a document so records can use it.',
  audience: 'human',
  aiMetadata: { description: 'Uploads a file as an attachment to a specific Grist document and returns its attachment metadata. Use it to store a file in Grist before referencing it from an attachment-type column; requires the document identifier and a file. Not idempotent — each call uploads a new attachment with a fresh ID.', idempotent: false },
  propertyGroups: [
    {
      key: 'location',
      display: 'section',
      label: 'Location',
      icon: 'location',
      props: ['workspace_id', 'document_id'],
    },
    {
      key: 'file',
      display: 'section',
      label: 'File',
      icon: 'paperclip',
      props: ['attachment', 'attachment_name'],
    },
  ],
  props: {
    workspace_id: commonProps.workspace_id,
    document_id: commonProps.document_id,
    attachment: Property.File({
      displayName: 'Attachment',
      required: true,
    }),
    attachment_name: Property.ShortText({
      displayName: 'Attachment Name',
      description: "Leave empty to keep the file's own name.",
      placeholder: 'invoice.pdf',
      required: false,
    }),
  },
  async run(context) {  
    const documentId = context.propsValue.document_id;
    const attachment = context.propsValue.attachment;
    const attachmentName = context.propsValue.attachment_name;

    const client = new GristAPIClient({
      domainUrl: context.auth.props.domain,
      apiKey: context.auth.props.apiKey,
    });

    const formData = new FormData();
    formData.append(
      'upload',
      Buffer.from(attachment.base64, 'base64'),
      attachmentName || attachment.filename
    );

    const response = await client.makeRequest<number[]>(
      HttpMethod.POST,
      `/docs/${documentId}/attachments`,
      { ...formData.getHeaders() },
      undefined,
      formData
    );

    const attachmentId = response[0];

    const attachmentMetadata = await client.getDocumentAttachmentMetadata(
      documentId,
      attachmentId
    );

    return {
      id: attachmentId,
      fields: attachmentMetadata,
    };
  },
});
