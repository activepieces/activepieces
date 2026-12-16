import { Property } from "@activepieces/pieces-framework";
import { makeRequest } from "./client";
import { HttpMethod } from "@activepieces/pieces-common";
import { AgentXAuth } from "./auth";

export const AgentIdDropdown = Property.Dropdown<string,true,typeof AgentXAuth>({
  auth: AgentXAuth,
  displayName: "Agent",
  required: true, // ensures the value is always a string, not undefined
  refreshers: ["auth"],
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: "Connect your AgentX account first",
        options: [],
      };
    }

    try {
      const agents = await makeRequest(auth.secret_text, HttpMethod.GET, "/agents");

      if (agents.length === 0) {
        return {
          disabled: false,
          options: [],
          placeholder: "No agents found. Create one in AgentX first.",
        };
      }

      return {
        disabled: false,
        options: agents.map((agent: any) => ({
          label: agent.name || `Agent ${agent._id}`,
          value: agent._id, // must be string
        })),
      };
    } catch (error: any) {
      return {
        disabled: true,
        placeholder: "Could not load agents. Check your connection.",
        options: [],
      };
    }
  },
});

export const ConversationIdDropdown = Property.Dropdown({
  auth: AgentXAuth,
  displayName: "Conversation",
  description: "Conversations of the selected agent.",
  required: false,
  refreshers: ["auth", "agentId"], 
  options: async ({ auth, agentId }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: "Connect your AgentX account first",
        options: [],
      };
    }

    if (!agentId) {
      return {
        disabled: true,
        placeholder: "Select an agent first",
        options: [],
      };
    }

    try {
      const conversations = await makeRequest(
        auth.secret_text,
        HttpMethod.GET,
        `/agents/${agentId}/conversations`
      );

      if (conversations.length === 0) {
        return {
          disabled: false,
          options: [],
          placeholder: "No conversations found for this agent.",
        };
      }

      return {
        disabled: false,
        options: conversations.map((c: any) => ({
          label: c.title || `Conversation ${c._id}`,
          value: c._id,
        })),
      };
    } catch (error: any) {
      return {
        disabled: true,
        placeholder: "Could not load conversations. Check your connection.",
        options: [],
      };
    }
  },
});
