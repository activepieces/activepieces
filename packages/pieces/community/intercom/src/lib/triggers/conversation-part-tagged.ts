import {
	createTrigger,
	TriggerStrategy,
} from '@activepieces/pieces-framework';
import { intercomAuth } from '../auth';
import { intercomClient } from '../common';
import { tagIdProp } from '../common/props';
import { CONVERSATION_PART_TAG_SAMPLE } from '../common/webhook-samples';
import { conversationPartTaggedTriggerOutputSchema } from '../output-schemas';

export const conversationPartTagged = createTrigger({
  name: 'conversationPartTagged',
  classification: 'READ',
  displayName: 'Tag Added to Conversation Message',
  description: 'Triggers when a message in a conversation is tagged.',
  aiMetadata: {
    description: 'Fires when a tag is applied to an individual part (message) within a conversation in Intercom. An optional Tag input limits the trigger to a specific tag; if left empty it fires for any tag added to a conversation part. Outputs the affected conversation and the tag that was added.',
  },
  props: {
    tagId: tagIdProp({ displayName: 'Tag', required: false, description: 'Leave empty to trigger on any tag.' }),
  },
  outputSchema: conversationPartTaggedTriggerOutputSchema,
  auth: intercomAuth,
  type: TriggerStrategy.APP_WEBHOOK,
  async onEnable(context) {
    const client = await intercomClient(context.auth);
    const response = await client.admins.identify();

    if (!response.app?.id_code) {
      throw new Error('Could not find admin id code');
    }

    context.app.createListeners({
      events: ['conversation_part.tag.created'],
      identifierValue: response['app']['id_code'],
    });
  },
  async onDisable() {
		return;
	},

  async run(context) {
    const tag = context.propsValue.tagId;
    const payloadBody = context.payload.body as IntercomPayloadBodyType;
    if (!tag || payloadBody?.data?.item?.tag.id === tag) {
      return [payloadBody.data.item];
    }
    return [];
  },
  sampleData: CONVERSATION_PART_TAG_SAMPLE,
});

type IntercomPayloadBodyType = {
	data: {
		item: {
			tag: {
				id: string;
			};
		};
	};
};
