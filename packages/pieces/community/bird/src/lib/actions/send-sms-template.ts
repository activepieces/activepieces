import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const sendSmsTemplateAction = createAction({
  auth: birdAuth,
  name: 'sms_send_template',
  displayName: 'Send SMS from Template',
  description: 'Send an SMS using a template saved in Bird.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send an SMS from an active Bird SMS template, filling in its variables. Leave From empty for Bird built-in templates (slugs starting with bird_), which choose their own sender. The response confirms acceptance, not delivery; use Get SMS with the returned ID. This sends a message and may incur charges. A stable Idempotency key is needed for deliberate retries; do not assume repeated calls are idempotent.',
    idempotent: false,
  },
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description:
        "Number or sender name to send from. Leave empty to use your workspace default, and always for Bird's built-in templates (bird_…), which pick their own sender.",
      required: false,
    }),
    to: Property.ShortText({
      displayName: 'To',
      description:
        'Recipient phone number with country code, for example +14155550100.',
      required: true,
    }),
    templateId: birdProps.templateId({ required: true, channel: 'sms' }),
    templateLanguage: birdProps.templateLanguage({ channel: 'sms' }),
    variables: birdProps.templateVariables({ channel: 'sms' }),
    smartEncoding: birdProps.yesNo({
      displayName: 'Smart Encoding',
      description:
        'Swap special characters (like curly quotes) for plain ones, so long messages split into fewer parts.',
      required: false,
      advanced: true,
    }),
    tags: birdProps.tags({}),
    metadata: birdProps.metadata({ required: false }),
    idempotencyKey: birdProps.idempotencyKey({ required: false }),
  },
  propertyGroups: [
    { key: 'recipient', display: 'section', label: 'Sender and recipient', props: ['from', 'to'] },
    { key: 'content', display: 'section', label: 'Template', props: ['templateId', 'templateLanguage', 'variables'] },
  ],
  outputSchema: birdOutputSchemas.smsMessage,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/sms/messages',
      headers: birdUtils.idempotencyHeaders({ key: propsValue.idempotencyKey }),
      body: {
        from: birdUtils.text(propsValue.from),
        to: propsValue.to,
        template: {
          ...birdUtils.templateReference({
            templateId: propsValue.templateId,
            language: propsValue.templateLanguage,
          }),
          parameters: birdUtils.templateValues({ value: propsValue.variables }),
        },
        options:
          propsValue.smartEncoding === undefined || propsValue.smartEncoding === null
            ? undefined
            : { smart_encoding: propsValue.smartEncoding },
        tags: birdUtils.tags({ value: propsValue.tags }),
        metadata: birdUtils.object(propsValue.metadata),
      },
    });
  },
});
