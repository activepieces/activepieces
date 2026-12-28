import { createAction, Property } from '@activepieces/pieces-framework';
import { AgentXAuth } from '../common/auth';
import { makeRequest } from '../common/client';
import { HttpMethod } from '@activepieces/pieces-common';
import { ConversationIdDropdown } from '../common/dropdown';
import { AgentIdDropdown } from '../common/dropdown';

export const sendMessageToExistingConversation = createAction({
  auth: AgentXAuth,
  name: 'sendMessageToExistingConversation',
  classification: 'WRITE',
  displayName: 'Send Message',
  description: "Send a message in a conversation and get the agent's reply.",
  audience: 'both',
  aiMetadata: { description: 'Posts a message into an existing AgentX conversation (by conversation ID) and gets the agent reply, with a selectable response mode (chat or search) and an optional memory-context window controlling how many prior messages the agent considers. Use this to continue an already-created conversation; create the conversation first to obtain its ID. Each call appends a new message and produces a new reply (not idempotent).', idempotent: false },
  propertyGroups: [
    { key: 'destination', display: 'section', label: 'Send to', icon: 'send', props: ['agentId', 'conversationId'] },
    { key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['agentMode', 'message'] },
  ],
  props: {
      agentId: AgentIdDropdown,
    conversationId: ConversationIdDropdown,
    agentMode: Property.StaticDropdown({
      displayName: "Agent Mode",
      description: "How the agent answers.",
      required: true,
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: "Chat", value: "chat", icon: "text" },
          { label: "Search", value: "search", icon: "filter" },
        ],
      },
    }),
    message: Property.LongText({
      displayName: "Message",
      placeholder: "Hi! Can you summarise our last order?",
      required: true,
    }),
    context: Property.Number({
      displayName: "Messages to Remember",
      description: "Earlier messages the agent reads; 0 means as many as possible.",
      required: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const { conversationId, agentMode, message, context } = propsValue;

    const response = await makeRequest(
      auth.secret_text,
      HttpMethod.POST,
      `/conversations/${conversationId}/message`,
      {
        conversationId,
        agentMode,
        message,
        context,
      }
    )
    return response;
  },
});
