import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { makeRequest } from "../common/client";
import { AgentXAuth } from "../common/auth";
import { HttpMethod } from "@activepieces/pieces-common";
import { AgentIdDropdown, ConversationIdDropdown } from "../common/dropdown";

export const findConversation = createAction({
  auth: AgentXAuth,
  name: "find_conversation",
  classification: 'SEARCH',
  displayName: "Find Conversation",
  description: "Find an agent's conversations by ID or name.",
  audience: 'both',
  aiMetadata: { description: "Lists conversations belonging to a specific AgentX agent (by agent ID); optionally filter to a single conversation by exact conversation ID, or by name (a partial, case-insensitive match against the name derived from the conversation's first message). Leave both filters blank to return all of the agent's conversations. Use this to resolve a conversation ID before sending or finding messages. Read-only and idempotent.", idempotent: true },
  propertyGroups: [
    { key: 'agent', display: 'section', label: 'Look in', icon: 'user', props: ['agentId'] },
    { key: 'filters', display: 'section', label: 'Filter by', icon: 'filter', props: ['filtersInfo', 'conversationId', 'conversationName'] },
  ],
  props: {
    agentId: AgentIdDropdown,
    filtersInfo: Property.MarkDown({
      value: 'Leave both blank to list every conversation.',
      variant: MarkdownVariant.INFO,
    }),
    conversationId: Property.ShortText({
      displayName: "Conversation ID",
      description: "Exact ID of the conversation.",
      required: false,
    }),
    conversationName: Property.ShortText({
      displayName: "Conversation Name",
      description: "Text from the first 30 characters of the first message.",
      placeholder: "refund",
      required: false,
    }),
  },

  async run({ auth, propsValue }) {
    const { agentId, conversationId, conversationName } = propsValue;

    const addName = (conversation: any) => ({
      ...conversation,
      name:
        conversation.messages?.[0]?.text?.slice(0, 30) ||
        `Conversation ${conversation._id || conversation.id}`,
    });


    const conversations = await makeRequest(
      auth.secret_text,
      HttpMethod.GET,
      `/agents/${agentId}/conversations`
    );

    if (!Array.isArray(conversations)) {
      throw new Error(
        "Unexpected response from AgentX API: expected an array of conversations."
      );
    }

    const conversationsWithName = conversations.map(addName);

    return conversationsWithName.filter(
      (c) =>
        (!conversationId || c.id === conversationId || c._id === conversationId) &&
        (!conversationName ||
          c.name.toLowerCase().includes(conversationName.toLowerCase()))
    );
  },
});
