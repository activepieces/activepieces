import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const sendWhatsappTemplateAction = createAction({
  auth: birdAuth,
  name: 'whatsapp_send_template',
  displayName: 'Send WhatsApp Template Message',
  description: 'Send an approved WhatsApp template. Works at any time, unlike free-form messages.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send an approved Bird WhatsApp template, filling in its variables. Templates can reach contacts at any time, unlike free-form messages. Leave From empty for Bird-managed templates (slugs starting with bird_), which choose their own sender. The response confirms acceptance, not delivery; use Get WhatsApp Message with the returned ID. This sends a message and may incur charges. A stable Idempotency key is needed for deliberate retries; do not assume repeated calls are idempotent.',
    idempotent: false,
  },
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description:
        "Your WhatsApp business number with country code. Leave empty for Bird's built-in templates (bird_…), which pick their own sender.",
      required: false,
    }),
    to: Property.ShortText({
      displayName: 'To',
      description: 'Recipient phone number with country code, for example +14155550100.',
      required: true,
    }),
    templateId: birdProps.templateId({ required: true, channel: 'whatsapp' }),
    templateLanguage: birdProps.templateLanguage({ channel: 'whatsapp' }),
    variables: birdProps.templateVariables({ channel: 'whatsapp' }),
    templateComponents: Property.Json({
      displayName: 'Template Components (JSON)',
      description:
        'For templates with header media or button values: the full components array. Used instead of Template variables when set.',
      required: false,
      advanced: true,
    }),
    inReplyToMessageId: Property.ShortText({
      displayName: 'In Reply To Message ID',
      description: 'Quote an earlier message above this one, like replying in WhatsApp.',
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
  outputSchema: birdOutputSchemas.whatsappMessage,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/whatsapp/messages',
      headers: birdUtils.idempotencyHeaders({ key: propsValue.idempotencyKey }),
      body: {
        from: birdUtils.text(propsValue.from),
        to: propsValue.to,
        template: {
          ...birdUtils.templateReference({
            templateId: propsValue.templateId,
            language: propsValue.templateLanguage,
          }),
          components:
            birdUtils.jsonArray({
              value: propsValue.templateComponents,
              label: 'Template components (JSON)',
            }) ?? bodyComponents({ variables: propsValue.variables }),
        },
        in_reply_to_message_id: birdUtils.text(propsValue.inReplyToMessageId),
        tags: birdUtils.tags({ value: propsValue.tags }),
        metadata: birdUtils.object(propsValue.metadata),
      },
    });
  },
});

function bodyComponents({
  variables,
}: {
  variables: Record<string, unknown> | undefined;
}): unknown[] | undefined {
  const values = birdUtils.templateValues({ value: variables });
  if (!values) {
    return undefined;
  }
  const entries = Object.entries(values);
  const positional = entries.every(([name]) => /^\d+$/.test(name));
  const ordered = positional
    ? entries.sort(([a], [b]) => Number(a) - Number(b))
    : entries;
  return [
    {
      type: 'body',
      parameters: ordered.map(([name, text]) => ({
        type: 'text',
        text,
        ...(positional ? {} : { name }),
      })),
    },
  ];
}
