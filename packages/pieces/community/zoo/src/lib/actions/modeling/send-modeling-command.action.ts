import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'

export const sendModelingCommandAction = createAction({
  name: 'send_modeling_command',
  classification: 'READ',
  displayName: 'Send Modeling Command',
  description: 'Get the modeling WebSocket address together with your command',
  audience: 'both',
  aiMetadata: { description: 'Return the fixed Zoo modeling WebSocket URL and echo the supplied command back, for a client to send over its own connection. It makes no request and does not run the command, so it is safe to call repeatedly.', idempotent: true },
  auth: zooAuth,
  // category: 'Modeling',
  props: {
    notice: Property.MarkDown({
      value: 'This step returns the WebSocket address and your command. It does not run the command.',
      variant: MarkdownVariant.INFO,
    }),
    command: Property.Object({
      displayName: 'Command',
      required: true,
      description: 'The modeling command to send',
    }),
  },
  async run({ propsValue }) {
    return {
      websocketUrl: 'wss://api.zoo.dev/ws/modeling/commands',
      command: propsValue.command,
    };
  },
});
