import { createAction, Property } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { pandadocApi } from '../common/api';
import { pandadocProps } from '../common/props';
import { pandadocInputs } from '../common/inputs';
import { pandadocSchemas } from '../common/schemas';

export const sendDocument = createAction({
  auth: pandadocAuth,
  name: 'send_document',
  classification: 'WRITE',
  displayName: 'Send Document',
  description: 'Sends a draft document to its recipients for viewing or signing.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a PandaDoc document that is in draft status to its recipients by email, with an optional subject and message. Silent sends without emailing (useful with signing links). Fails with a conflict if the document is still uploading or already sent. Not idempotent: each call sends again.',
    idempotent: false,
  },
  props: {
    document_id: { ...pandadocProps.documentId(), description: 'Must be a draft. From a trigger, a create step or Find Documents.' },
    subject: Property.ShortText({ displayName: 'Email Subject', placeholder: 'Your proposal from Acme', required: false }),
    message: Property.LongText({ displayName: 'Email Message', required: false }),
    silent: Property.Checkbox({
      displayName: 'Send Without Email',
      description: 'No email goes to recipients or the sender. Approvers still get theirs.',
      required: false,
      defaultValue: false,
    }),
    sender_email: Property.ShortText({
      displayName: 'Sender Email',
      description: 'Workspace member to send as. Empty: the API key owner.',
      placeholder: 'sales@example.com',
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'document', display: 'section', label: 'Document', icon: 'file', props: ['document_id'] },
    { key: 'email', display: 'section', label: 'Email', icon: 'send', props: ['subject', 'message', 'sender_email', 'silent'] },
  ],
  outputSchema: pandadocSchemas['sentDocument'],
  async run({ auth, propsValue }) {
    const subject = pandadocInputs.optionalString(propsValue.subject);
    const message = pandadocInputs.optionalString(propsValue.message);
    const senderEmail = pandadocInputs.optionalString(propsValue.sender_email);
    return pandadocApi.sendDocument({
      apiKey: auth.secret_text,
      documentId: pandadocInputs.requiredString({ value: propsValue.document_id, label: 'Document ID' }),
      body: {
        silent: propsValue.silent === true,
        ...(subject === undefined ? {} : { subject }),
        ...(message === undefined ? {} : { message }),
        ...(senderEmail === undefined ? {} : { sender: { email: senderEmail } }),
      },
    });
  },
});
