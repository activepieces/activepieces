import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { propsValidation } from '@activepieces/pieces-common';
import { googleChatApiAuth, googleChatCommon } from '../common';
import {
  projectsDropdown,
  spacesDropdown,
  spacesMembersDropdown,
  triggerLimitsNotice,
} from '../common/props';
import { googleChatAPIService } from '../common/requests';

export const newMention = createTrigger({
  auth: googleChatApiAuth,
  name: 'newMention',
  classification: 'READ',
  displayName: 'New Mention',
  description: 'Triggers when a new mention is received in Google Chat.',
  aiMetadata: {
    description: 'Fires when a new message containing an @-mention of a user is posted in Google Chat, delivered via a Pub/Sub webhook subscription. Optionally narrow it to mentions of one specific space member; otherwise it fires on any user mention in the watched space.',
  },
  props: {
    notice: triggerLimitsNotice,
    projectId: projectsDropdown(['auth']),
    spaceId: spacesDropdown({refreshers: ['auth']}),
    spaceMemberId: spacesMembersDropdown(['auth', 'spaceId']),
  },
  propertyGroups: [
    {
      key: 'project',
      display: 'section',
      label: 'Google Cloud',
      icon: 'sliders',
      props: ['notice', 'projectId'],
    },
    {
      key: 'watch',
      display: 'section',
      label: 'What to watch',
      icon: 'filter',
      props: ['spaceId', 'spaceMemberId'],
    },
  ],
  sampleData: {},
  type: TriggerStrategy.WEBHOOK,
  async onEnable({ auth, propsValue, webhookUrl, store }) {
    await propsValidation.validateZod(propsValue, googleChatCommon.newMentionTriggerSchema);

    const { projectId, spaceId } = propsValue;
    const accessToken = auth.access_token;

    const topicName = `acp-topic-${Date.now()}`;
    const subscriptionName = `acp-sub-${Date.now()}`;

    await googleChatAPIService
      .cleanupWebhookResources({
        accessToken,
        event_type: 'google.workspace.chat.message.v1.created',
        projectId: projectId as string,
      })
      .catch((err) => {
        console.log('Error cleaning up webhook resources', err);
      });

    await googleChatAPIService.createPubSubTopic({
      accessToken,
      projectId: projectId as string,
      topicName,
    });

    await googleChatAPIService.grantTopicPermissions({
      accessToken,
      projectId: projectId as string,
      topicName,
    });

    const targetResource = `//chat.googleapis.com/${
      spaceId ? spaceId : 'spaces/-'
    }`;

    await googleChatAPIService.createWebhookSubscription({
      accessToken,
      projectId: projectId as string,
      topic: topicName,
      subscriptionName,
      webhookUrl,
      eventTypes: ['google.workspace.chat.message.v1.created'],
      targetResource,
    });
  },
  async onDisable({ auth, propsValue: { projectId }, store }) {
    const accessToken = auth.access_token;

    await googleChatAPIService
      .cleanupWebhookResources({
        accessToken,
        event_type: 'google.workspace.chat.message.v1.created',
        projectId: projectId as string,
      })
      .catch((err) => {
        console.log('Error cleaning up webhook resources during disable', err);
      });
  },
  async run(context) {
    const messageData = JSON.parse(
      Buffer.from(
        (context.payload.body as any).message.data,
        'base64'
      ).toString('utf-8')
    );

    const { spaceMemberId } = context.propsValue;

    if (!messageData.message?.annotations) {
      return [];
    }

    const mentions = messageData.message.annotations.filter(
      (a: any) => a.type === 'USER_MENTION'
    );

    if (mentions.length === 0) {
      return [];
    }

    if (spaceMemberId) {
      const isMatch = mentions.some(
        (m: any) => m.userMention?.user?.name === spaceMemberId
      );

      if (!isMatch) {
        return [];
      }
    }

    return [messageData];
  },
});
