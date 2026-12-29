import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { feishuLarkAuth } from '../auth';
import { feishuLarkCommons } from '../common';

export const feishuLarkSendMessageAction = createAction({
  auth: feishuLarkAuth,
  name: 'send_message',
  classification: 'WRITE',
  description: 'Send a text or interactive card message to a Feishu / Lark group via a custom bot webhook.',
  audience: 'human',
  aiMetadata: {
    description:
      'Posts a message to the Feishu / Lark group bound to the custom bot webhook in the connection. Supports plain text and interactive cards. Use for notifications and alerts. Not idempotent: each call sends a new message.',
    idempotent: false,
  },
  displayName: 'Send Message',
  props: {
    message_type: Property.StaticDropdown({
      displayName: 'Message Type',
      required: true,
      defaultValue: 'text',
      options: {
        options: [
          { label: 'Text', value: 'text' },
          { label: 'Interactive Card', value: 'interactive' },
        ],
      },
    }),
    text: Property.LongText({
      displayName: 'Text',
      description: 'Message text. Required when Message Type is Text.',
      required: false,
    }),
    card: Property.Json({
      displayName: 'Card',
      description:
        'Interactive card JSON object, following the Feishu / Lark card schema. Required when Message Type is Interactive Card.',
      required: false,
    }),
  },
  async run(ctx) {
    const messageType = ctx.propsValue['message_type'];
    let body: Record<string, unknown>;
    if (messageType === 'interactive') {
      const card = ctx.propsValue['card'];
      if (!card || typeof card !== 'object') {
        throw new Error('Card JSON is required when Message Type is Interactive Card.');
      }
      body = { msg_type: 'interactive', card };
    } else {
      const text = ctx.propsValue['text'];
      if (!text) {
        throw new Error('Text is required when Message Type is Text.');
      }
      body = { msg_type: 'text', content: { text } };
    }
    const response = await httpClient.sendRequest<{ code: number; msg: string }>({
      method: HttpMethod.POST,
      url: ctx.auth.props.webhook_url,
      body: feishuLarkCommons.buildSignedBody({
        body,
        secret: ctx.auth.props.secret,
      }),
    });
    if (response.body.code !== 0) {
      throw new Error(`Feishu / Lark webhook error ${response.body.code}: ${response.body.msg}`);
    }
    return response.body;
  },
});
