import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const sendEmailTemplateAction = createAction({
  auth: birdAuth,
  name: 'email_send_template',
  displayName: 'Send Email from Template',
  description: 'Send an email using a template saved in Bird.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send an email from an active Bird email template, filling in its variables. The sender must be on a domain verified in Bird. The response confirms acceptance, not delivery; use Get Email with the returned ID. This sends a message and may incur charges. A stable Idempotency key is needed for deliberate retries; do not assume repeated calls are idempotent.',
    idempotent: false,
  },
  props: {
    ...birdProps.emailEnvelope(),
    templateId: birdProps.templateId({ required: true, channel: 'email' }),
    templateLanguage: birdProps.templateLanguage({ channel: 'email' }),
    variables: birdProps.templateVariables({ channel: 'email' }),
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
      label: 'Template',
      props: ['templateId', 'templateLanguage', 'variables', 'attachments'],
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
    return await birdClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/email/messages',
      headers: birdUtils.idempotencyHeaders({ key: propsValue.idempotencyKey }),
      body: {
        ...birdUtils.emailEnvelope({ props: propsValue }),
        template: {
          ...birdUtils.templateReference({
            templateId: propsValue.templateId,
            language: propsValue.templateLanguage,
          }),
          parameters: birdUtils.templateValues({ value: propsValue.variables }),
        },
      },
    });
  },
});
