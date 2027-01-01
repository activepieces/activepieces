import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { pandadocApi } from '../common/api';
import { pandadocProps } from '../common/props';
import { pandadocFiles } from '../common/files';
import { pandadocInputs } from '../common/inputs';
import { pandadocSchemas } from '../common/schemas';

export const createDocumentFromFile = createAction({
  auth: pandadocAuth,
  name: 'create_document_from_file',
  classification: 'WRITE',
  displayName: 'Create Document from File',
  description: 'Creates a document from a PDF or DOCX file, or a public link to a PDF.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a PandaDoc document from a PDF/DOCX file or public URL, with recipients. If the PDF has PandaDoc field tags, every tag must get a value in Field Values (keyed by tag name) and recipient roles must match the tag roles; set Parse Form Fields for PDFs with fillable form fields instead. By default waits until the document is ready to send. Not idempotent: each call creates a new document.',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({ displayName: 'Document Name', required: true, placeholder: 'Proposal for Acme' }),
    file_note: Property.MarkDown({
      value: 'Add a **File** or a **File URL**. The file is used if both are set.',
      variant: MarkdownVariant.INFO,
    }),
    file: Property.File({ displayName: 'File', description: 'PDF or DOCX from an earlier step.', required: false }),
    url: Property.ShortText({ displayName: 'File URL', description: 'Public HTTPS link to a PDF file.', required: false, placeholder: 'https://example.com/proposal.pdf' }),
    recipients: pandadocProps.recipients(),
    fields_note: Property.MarkDown({
      value: 'Every field tag that has an ID needs a value here, or creation fails. Leave the ID out of signature tags, because they cannot be filled.',
      variant: MarkdownVariant.INFO,
    }),
    fields: pandadocProps.fieldValues(),
    parse_form_fields: Property.Checkbox({
      displayName: 'Parse Form Fields',
      description: 'On for PDFs with fillable fields, off for PandaDoc field tags.',
      required: false,
      defaultValue: false,
    }),
    folder_id: Property.ShortText({ displayName: 'Folder ID', description: 'From List Document Folders.', required: false }),
    tags: Property.Array({ displayName: 'Tags', description: 'Used to filter documents in PandaDoc.', required: false }),
    metadata: Property.Object({ displayName: 'Metadata', description: 'Extra keys and values to store with the document.', required: false }),
    wait_until_ready: pandadocProps.waitUntilReady(),
  },
  propertyGroups: [
    { key: 'document', display: 'section', label: 'Document', icon: 'file', props: ['name', 'file_note', 'file', 'url'] },
    { key: 'recipients', display: 'section', label: 'Recipients', icon: 'users', props: ['recipients'] },
    { key: 'fields', display: 'section', label: 'Fields', icon: 'text', props: ['fields_note', 'fields', 'parse_form_fields'] },
    { key: 'organize', display: 'section', label: 'Organize', icon: 'tag', props: ['folder_id', 'tags', 'metadata'] },
  ],
  outputSchema: pandadocSchemas['createdDocument'],
  async run({ auth, propsValue }) {
    const fields = pandadocInputs.fieldValues(propsValue.fields);
    const tags = pandadocInputs.stringList(propsValue.tags);
    const metadata = pandadocInputs.stringRecord(propsValue.metadata);
    const folderId = pandadocInputs.optionalString(propsValue.folder_id);
    const recipients = pandadocInputs.recipients(propsValue.recipients);
    if (recipients.length === 0) {
      throw new Error('Add at least one recipient.');
    }
    const data = {
      name: pandadocInputs.requiredString({ value: propsValue.name, label: 'Document Name' }),
      recipients,
      parse_form_fields: propsValue.parse_form_fields === true,
      ...(Object.keys(fields).length > 0 ? { fields } : {}),
      ...(folderId === undefined ? {} : { folder_uuid: folderId }),
      ...(tags.length > 0 ? { tags } : {}),
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    };
    const waitForDraft = propsValue.wait_until_ready !== false;
    const file = pandadocFiles.readUploadFile({ value: propsValue.file, label: 'File' });
    if (file !== undefined) {
      return pandadocApi.createDocumentFromUpload({ apiKey: auth.secret_text, file, data, waitForDraft });
    }
    const url = pandadocInputs.optionalString(propsValue.url);
    if (url === undefined) {
      throw new Error('Provide a File or a File URL.');
    }
    return pandadocApi.createDocument({ apiKey: auth.secret_text, body: { ...data, url }, waitForDraft });
  },
});
