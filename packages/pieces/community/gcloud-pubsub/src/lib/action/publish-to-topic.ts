import { createAction, Property } from '@activepieces/pieces-framework';
import { common } from '../common';
import { googlePubsubAuth } from '../..';

export const publishToTopic = createAction({
  name: 'publish_to_topic',
  classification: 'WRITE',
  auth: googlePubsubAuth,
  displayName: 'Publish Message',
  description: 'Sends a message to a Pub/Sub topic.',
  audience: 'both',
  aiMetadata: { description: 'Publishes a message to a Google Cloud Pub/Sub topic, base64-encoding the provided JSON object as the message payload. Use to emit an event or hand data to downstream Pub/Sub subscribers. The topic must already exist (selected from the project), and each call delivers a new message, so it is not idempotent.', idempotent: false },
  props: {
    topic: Property.Dropdown({
      displayName: 'Topic',
      required: true,
      refreshers: ['auth'],
      auth: googlePubsubAuth,
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            options: [],
            placeholder: 'Please connect your account first',
          };
        }
        const json = auth.props.json;
        return common.getTopics(json);
      },
    }),
    message: Property.Object({
      displayName: 'Message',
      description: 'Key-value pairs sent as the JSON message body.',
      required: true,
    }),
  },
  async run(context) {
    const client = common.getClient(context.auth.props.json);
    const topic = context.propsValue.topic;

    const url = `https://pubsub.googleapis.com/v1/${topic}:publish`;
    const json = JSON.stringify(context.propsValue.message);
    const body = JSON.stringify({
      messages: [{ data: Buffer.from(json).toString('base64') }],
    });

    await client.request<{ messageIds: string[] }>({
      url,
      method: 'POST',
      body,
    });

    return json;
  },
});
