import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const sendEmailAction = createAction({
  auth: birdAuth,
  name: 'email_send',
  displayName: 'Send Email',
  description: 'Send an email with your own subject and body.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send an email with a subject and an HTML and/or plain-text body. The sender must be on a domain verified in Bird. The response confirms acceptance, not delivery; use Get Email with the returned ID. This sends a message and may incur charges. A stable Idempotency key is needed for deliberate retries; do not assume repeated calls are idempotent.',
    idempotent: false,
  },
  props: {
    ...birdProps.emailEnvelope(),
    subject: Property.ShortText({
      displayName: 'Subject',
      required: true,
    }),
    html: Property.LongText({
      displayName: 'HTML Body',
      description: 'Fill in the HTML body, the text body, or both.',
      required: false,
    }),
    text: Property.LongText({
      displayName: 'Text Body',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'recipient',
      display: 'section',
      label: 'Sender and recipients',
      props: ['from', 'to', 'cc', 'bcc', 'replyTo'],
    },
    {
      key: 'content',
      display: 'section',
      label: 'Message',
      props: ['subject', 'html', 'text', 'attachments'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Options',
      props: ['category', 'scheduledAt'],
    },
  ],
  outputSchema: birdOutputSchemas.emailMessage,
  async run({ auth, propsValue }) {
    const html = birdUtils.text(propsValue.html);
    const text = birdUtils.text(propsValue.text);
    if (!html && !text) {
      throw new Error('Fill in the HTML body, the text body, or both.');
    }
    return await birdClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/email/messages',
      headers: birdUtils.idempotencyHeaders({ key: propsValue.idempotencyKey }),
      body: {
        ...birdUtils.emailEnvelope({ props: propsValue }),
        subject: propsValue.subject,
        html,
        text,
      },
    });
  },
});
