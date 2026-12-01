import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';
import { argorantProps } from '../common/props';

export function conversationId(input: { conversation_id?: string; campaign_id?: string; lead_id?: string }): string {
  if (input.conversation_id && input.conversation_id.trim().length > 0) {
    return input.conversation_id.trim();
  }
  if (input.campaign_id && input.lead_id) {
    return `native-conversation:lead:${input.campaign_id.trim()}:${input.lead_id.trim()}`;
  }
  throw new Error('Give the Campaign ID and Lead ID from the reply trigger, or a Conversation ID.');
}

export const setReplyStatusAction = createAction({
  auth: argorantAuth,
  name: 'set_reply_status',
  displayName: 'Set Reply Status',
  description: 'Label a conversation in the Argorant inbox, e.g. Interested, Meeting request or Not interested.',
  props: {
    campaign_id: Property.ShortText({
      displayName: 'Campaign ID',
      description: 'campaign_id from the "New Reply" trigger.',
      required: false,
    }),
    lead_id: Property.ShortText({
      displayName: 'Lead ID',
      description: 'lead_id from the "New Reply" trigger.',
      required: false,
    }),
    conversation_id: Property.ShortText({
      displayName: 'Conversation ID',
      description: 'Instead of Campaign ID and Lead ID: the id from the Argorant inbox.',
      required: false,
    }),
    status: argorantProps.replyStatusDropdown(),
  },
  async run(context) {
    const id = conversationId(context.propsValue);
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/inbox/${encodeURIComponent(id)}/classify`,
      body: { classification: context.propsValue.status },
    });
  },
});
