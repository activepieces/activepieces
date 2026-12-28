import { createAction, Property } from '@activepieces/pieces-framework';
import { AgentXAuth } from '../common/auth';
import { AgentIdDropdown } from '../common/dropdown';
import { makeRequest } from '../common/client';
import { HttpMethod } from '@activepieces/pieces-common';


export const createConversationWithSingleAgent = createAction({
  auth: AgentXAuth,
  name: 'createConversationWithSingleAgent',
  classification: 'WRITE',
  displayName: 'Create Conversation',
  description: 'Start a new conversation with an agent.',
  audience: 'both',
  aiMetadata: { description: 'Opens a new conversation thread with a specific AgentX agent (identified by agent ID), choosing the conversation type (chat, search, or ecommerce). Use this to begin an interaction before sending messages; it does not send any message itself. Each call starts a fresh conversation, so calling it repeatedly creates multiple separate conversations (not idempotent).', idempotent: false },
  propertyGroups: [
    { key: 'conversation', display: 'section', label: 'New conversation', icon: 'reply', props: ['agentId', 'type'] },
  ],
  props: {
    agentId: AgentIdDropdown,
    type: Property.StaticDropdown({
      displayName: "Conversation Type",
      description: "How the agent handles this conversation.",
      required: true,
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: "Chat", value: "chat", icon: "text" },
          { label: "Search", value: "search", icon: "filter" },
          { label: "Ecommerce", value: "ecommerce", icon: "tag" },
        ],
      },
    }),

  },
  async run({ auth, propsValue }) {
    const { agentId, type } = propsValue;

    const response = await makeRequest(
      auth.secret_text,
      HttpMethod.POST,
      `/agents/${agentId}/conversations/new`,
      {
        type
      }
    )
    return response;
  },
});
