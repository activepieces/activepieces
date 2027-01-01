import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { pandadocApi } from '../common/api';
import { pandadocFiles } from '../common/files';
import { pandadocInputs } from '../common/inputs';
import { pandadocSchemas } from '../common/schemas';
import { documentDropdown } from '../common/dynamic-dropdowns';

export const createAttachment = createAction({
  auth: pandadocAuth,
  name: 'createAttachment',
  classification: 'WRITE',
  displayName: 'Create Attachment',
  description: 'Adds an attachment to a document, from a file URL or an uploaded file.',
  audience: 'human',
  aiMetadata: {
    description: 'Attach a file to an existing PandaDoc document, from a public URL or a file. Not idempotent: each call adds another attachment.',
    idempotent: false,
  },
  props: {
    document_id: documentDropdown,
    file_note: Property.MarkDown({
      value: 'Add a **File** or a **File URL**. The file is used if both are set.\n\nPandaDoc downloads a File URL after this step ends. If the download fails, nothing is attached and no error is shown.',
      variant: MarkdownVariant.INFO,
    }),
    source: Property.ShortText({
      displayName: 'File URL',
      description: 'Public HTTPS link that opens the file without a redirect.',
      required: false,
      placeholder: 'https://example.com/terms.pdf',
    }),
    file: Property.File({
      displayName: 'File',
      description: 'File from an earlier step.',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Attachment Name',
      description: 'The name shown in PandaDoc.',
      required: false,
      placeholder: 'Terms and Conditions',
    }),
  },
  propertyGroups: [
    { key: 'document', display: 'section', label: 'Document', icon: 'file', props: ['document_id'] },
    { key: 'attachment', display: 'section', label: 'Attachment', icon: 'paperclip', props: ['file_note', 'file', 'source', 'name'] },
  ],
  outputSchema: pandadocSchemas['rawAttachment'],
  async run({ auth, propsValue }) {
    return pandadocApi.createAttachmentRaw({
      apiKey: auth.secret_text,
      documentId: pandadocInputs.requiredString({ value: propsValue.document_id, label: 'Document' }),
      url: pandadocInputs.optionalString(propsValue.source),
      file: pandadocFiles.readUploadFile({ value: propsValue.file, label: 'File' }),
      name: pandadocInputs.optionalString(propsValue.name),
    });
  },
});
