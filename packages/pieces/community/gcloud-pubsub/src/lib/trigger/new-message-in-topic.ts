import {
  MarkdownVariant,
  Property,
  createTrigger,
} from '@activepieces/pieces-framework';
import { TriggerStrategy } from '@activepieces/pieces-framework';

import { googlePubsubAuth } from '../..';
import { common } from '../common';

export const newMessageInTopic = createTrigger({
  auth: googlePubsubAuth,
  name: 'new_message_in_topic',
  classification: 'READ',
  displayName: 'New Message',
  description: 'Triggers when a message is published to a topic.',
  aiMetadata: {
    description: 'Fires when a new message is published to the configured Google Cloud Pub/Sub topic. On enable it creates a push subscription pointing at the flow webhook, so each delivered message represents one event published to that topic.',
  },
  props: {
    topic: Property.Dropdown({
      displayName: 'Topic',
      required: true,
      auth: googlePubsubAuth,
      refreshers: ['auth'],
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
    setup_info: Property.MarkDown({
      value:
        'A push subscription with this name is created when you test or turn on the flow, and deleted when the flow turns off.',
      variant: MarkdownVariant.INFO,
    }),
    subscription: Property.ShortText({
      displayName: 'Subscription Name',
      description:
        'Letters, numbers and dashes, starting with a letter. Must be new.',
      placeholder: 'e.g. new-orders',
      required: true,
    }),
    ackDeadlineSeconds: Property.Number({
      displayName: 'Acknowledgement Deadline',
      description:
        'Seconds Pub/Sub waits for a reply before resending a message (10–600).',
      required: true,
      defaultValue: 100,
      display: 'stepper',
      min: 10,
      max: 600,
      step: 10,
    }),
  },
  type: TriggerStrategy.WEBHOOK,
  onEnable: async (context) => {
    const json = context.auth.props.json;
    const client = common.getClient(json);

    const { topic, subscription } = context.propsValue;
    const project = common.getProjectId(context.auth.props.json);

    const url = `https://pubsub.googleapis.com/v1/projects/${project}/subscriptions/${subscription}`;
    const body = {
      topic,
      pushConfig: {
        pushEndpoint: context.webhookUrl,
        attributes: {},
      },
      ackDeadlineSeconds: context.propsValue.ackDeadlineSeconds,
    };

    await client.request({
      url,
      method: 'PUT',
      data: JSON.stringify(body),
    });

    await context.store.put<ISubscriptionInfo>('_trigger', {
      project,
      subscription,
    });
  },
  onDisable: async (context) => {
    const response = await context.store.get<ISubscriptionInfo>('_trigger');

    if (response !== null && response !== undefined) {
      const json = context.auth.props.json;
      const client = common.getClient(json);
      const { project, subscription } = response;
      const url = `https://pubsub.googleapis.com/v1/projects/${project}/subscriptions/${subscription}`;

      await client.request({
        url,
        method: 'DELETE',
      });
    }
  },
  async run(context) {
    const payloadBody = context.payload.body as PayloadBody;
    const { data } = payloadBody.message;
    const object = data
      ? JSON.parse(Buffer.from(data, 'base64').toString())
      : {};

    return [object];
  },
  sampleData: {
    x: 1.0,
    y: -1.0,
    text: 'Just text sample',
  },
});

interface ISubscriptionInfo {
  project: string;
  subscription: string;
}

type PayloadBody = {
  message: {
    data: string;
  };
};
