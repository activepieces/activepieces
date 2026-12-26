import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';

export const getEmailBodyAction = createAction({
  auth: emailitAuth,
  name: 'get_email_body',
  displayName: 'Get Email Body',
  description: 'Retrieve the full HTML and plain-text body of a sent or received email.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fetches the full plain-text and HTML body of an outbound or inbound Emailit email by ID via GET /v2/emails/{id}/body. Useful immediately after the Inbound Email Received trigger when you need the message text. Safe to retry and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.emailBody,
  propertyGroups: [
    { key: 'email', display: 'section', label: 'Email', icon: 'inbox', props: ['email_id'] },
  ],
  props: {
    email_id: emailitProps.emailId({
      description: 'The Email ID (em_...) from Send Email, List Emails, or Inbound Email Received.',
    }),
  },
  async run({ auth, propsValue }) {
    const id = emailitClient.seg({ value: propsValue.email_id, label: 'Email ID' });
    return emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: `/emails/${id}/body`,
    });
  },
});
