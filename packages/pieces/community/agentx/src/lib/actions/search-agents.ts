import { createAction, Property } from "@activepieces/pieces-framework";
import { makeRequest } from "../common/client";
import { AgentXAuth } from "../common/auth";
import { HttpMethod } from "@activepieces/pieces-common";

export const searchAgents = createAction({
  auth: AgentXAuth,
  name: "search_agents",
  classification: 'SEARCH',
  displayName: "Search Agents",
  description: "Find agents by name or ID.",
  audience: 'both',
  aiMetadata: { description: 'Lists AgentX agents on the account, optionally narrowing the results by partial name match and/or exact agent ID; leave both filters blank to return all agents. Use this to discover available agents or resolve an agent ID before starting a conversation. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
    { key: 'agent', display: 'builder', label: 'Agent', icon: 'user', props: ['name', 'id'] },
  ],
  props: {
    name: Property.ShortText({
      displayName: "Agent Name",
      description: "Part of the agent's name.",
      icon: "type",
      placeholder: "Support Bot",
      required: false,
    }),
    id: Property.ShortText({
      displayName: "Agent ID",
      description: "Exact ID of the agent.",
      icon: "tag",
      required: false,
    }),
  },

  async run({ auth, propsValue }) {
    const { name, id } = propsValue;

    const agents = await makeRequest(auth.secret_text, HttpMethod.GET, "/agents");

    if (!Array.isArray(agents)) {
      throw new Error("Unexpected response from AgentX API: expected an array of agents.");
    }

    const filtered = agents.filter((agent: any) => {
      let matches = true;

      if (id) {
        matches = matches && agent._id === id;
      }

      if (name) {
        matches = matches && !!agent.name && agent.name.toLowerCase().includes(name.toLowerCase());
      }

      return matches;
    });

    return filtered;
  },
});
