import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { mailjetAuth } from '../auth';
import { mailjetApi } from '../common/api';
import { sendEmailOutputSchema } from '../output-schemas';

export const sendEmailAction = createAction({
  auth: mailjetAuth,
  name: 'send_email',
  outputSchema: sendEmailOutputSchema,
  classification: 'WRITE',
  displayName: 'Send Email',
  description: 'Send a text, HTML or template email through Mailjet',
  audience: 'human',
  aiMetadata: { description: 'Sends an email to one or more recipients via the Mailjet transactional send API. Supply the body inline as plain text and/or HTML, or set a Mailjet template ID to render a predefined template with optional variables. Use when delivering a notification, alert, or transactional message; the sender address must be a verified Mailjet sender. Not idempotent — each call dispatches a new email.', idempotent: false },
  propertyGroups: [
    { key: 'recipients', display: 'section', label: 'Recipients', icon: 'users', props: ['toEmails'] },
    { key: 'sender', display: 'section', label: 'Sender', icon: 'user', props: ['fromEmail', 'fromName'] },
    { key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['subject', 'contentNote', 'textPart', 'htmlPart'] },
    { key: 'template', display: 'section', label: 'Template', icon: 'file', props: ['templateId', 'templateVariables'] }
  ],
  props: {
    toEmails: Property.Array({
      displayName: 'To',
      description: 'One email address per item.',
      required: true
    }),
    fromEmail: Property.ShortText({
      displayName: 'Sender Email',
      description: 'Must be a verified sender in Mailjet.',
      placeholder: 'support@acme.com',
      width: 'half',
      required: true
    }),
    fromName: Property.ShortText({
      displayName: 'Sender Name',
      description: 'Shown in the inbox. Empty uses the sender email.',
      placeholder: 'Acme Support',
      width: 'half',
      required: false
    }),
    subject: Property.ShortText({
      displayName: 'Subject',
      placeholder: 'Your order has shipped',
      required: true
    }),
    contentNote: Property.MarkDown({
      value: 'Fill in a text body, an HTML body, or a template below.',
      variant: MarkdownVariant.INFO
    }),
    textPart: Property.LongText({
      displayName: 'Text Body',
      description: 'Plain text version of the email.',
      required: false
    }),
    htmlPart: Property.LongText({
      displayName: 'HTML Body',
      description: 'Formatted version of the email, written in HTML.',
      placeholder: '<p>Hello!</p>',
      required: false
    }),
    templateId: Property.Number({
      displayName: 'Template ID',
      description: 'Use a saved Mailjet template. Leave the bodies above empty.',
      required: false
    }),
    templateVariables: Property.Object({
      displayName: 'Template Variables',
      description: 'Key: a variable name in the template. Value: the text to fill in.',
      required: false
    })
  },
  async run({ propsValue, auth }) {
    return await mailjetApi.sendEmail({
      auth,
      fromEmail: propsValue.fromEmail,
      fromName: propsValue.fromName,
      toEmails: propsValue.toEmails,
      subject: propsValue.subject,
      textPart: propsValue.textPart,
      htmlPart: propsValue.htmlPart || undefined,
      templateId: propsValue.templateId,
      templateVariables: propsValue.templateVariables,
    });
  }
});
