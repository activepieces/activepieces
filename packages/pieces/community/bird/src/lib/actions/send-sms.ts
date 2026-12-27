import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const sendSmsAction = createAction({
  auth: birdAuth,
  name: 'sms_send',
  displayName: 'Send SMS',
  description: 'Send an SMS with your own text.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send an SMS text message with a category. The response confirms acceptance, not delivery; use Get SMS with the returned ID. This sends a message and may incur charges. A stable Idempotency key is needed for deliberate retries; do not assume repeated calls are idempotent.',
    idempotent: false,
  },
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description:
        'Number or sender name to send from. Leave empty to use your workspace default.',
      required: false,
    }),
    to: Property.ShortText({
      displayName: 'To',
      description:
        'Recipient phone number with country code, for example +14155550100.',
      required: true,
    }),
    text: Property.LongText({
      displayName: 'Message',
      required: true,
    }),
    category: Property.StaticDropdown({
      displayName: 'Category',
      description: 'Why you are sending. Bird applies the matching compliance rules.',
      required: true,
      options: {
        options: [
          { label: 'Transactional', value: 'transactional' },
          { label: 'Marketing', value: 'marketing' },
          { label: 'Authentication', value: 'authentication' },
          { label: 'Service', value: 'service' },
        ],
      },
    }),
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
    { key: 'content', display: 'section', label: 'Message', props: ['text', 'category'] },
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
        text: propsValue.text,
        category: propsValue.category,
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
