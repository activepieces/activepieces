import { createAction, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import { findAgentOutputSchema } from '../output-schemas';

interface ZendeskAgent {
  id: number;
  name: string;
  email: string;
  role: string;
  verified: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
  ticket_restriction?: string;
}

interface ZendeskUsersResponse {
  users: ZendeskAgent[];
}

export const findAgentAction = createAction({
  auth: zendeskAuth,
  name: 'find-agent',
  outputSchema: findAgentOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Agent',
  description: 'Find an agent by email or name.',
  audience: 'human',
  aiMetadata: { description: 'Finds an agent (staff/support team member) in Zendesk by searching for their email or name. Returns the first matching agent with their profile details. Useful for assigning tickets or sending notifications to specific agents.', idempotent: true },
  props: {
    search_type: Property.StaticDropdown({
      displayName: 'Search By',
      required: true,
      defaultValue: 'email',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Email', value: 'email', icon: 'send', description: 'Exact match' },
          { label: 'Name', value: 'name', icon: 'type', description: 'Partial match' },
        ],
      },
    }),
    search_value: Property.ShortText({
      displayName: 'Email or Name',
      description: 'The first matching agent is returned.',
      placeholder: 'agent@example.com',
      required: true,
    }),
  },
  async run({ propsValue, auth }) {
    const authentication = auth;
    const { search_type, search_value } = propsValue;

    if (!search_value || search_value.trim() === '') {
      throw new Error('Search value is required');
    }

    try {
      let url: string | undefined = `${getZendeskBaseUrl(authentication)}/users.json?role=agent&per_page=100`;
      let matchedAgent: ZendeskAgent | undefined;

      while (url && !matchedAgent) {
        const currentUrl: string = url;
        const response = await httpClient.sendRequest<ZendeskUsersResponse & { next_page?: string }>({
          url: currentUrl,
          method: HttpMethod.GET,
          authentication: getZendeskAuthentication(authentication),
        });

        const agents = response.body.users || [];

        matchedAgent =
          search_type === 'email'
            ? agents.find(
                (agent) => agent.email && agent.email.toLowerCase() === search_value.toLowerCase()
              )
            : agents.find(
                (agent) => agent.name && agent.name.toLowerCase().includes(search_value.toLowerCase())
              );

        url = response.body.next_page;
      }

      if (!matchedAgent) {
        throw new Error(
          `No agent found with ${search_type} containing "${search_value}"`
        );
      }

      return {
        success: true,
        agent: matchedAgent,
        id: matchedAgent.id,
        name: matchedAgent.name,
        email: matchedAgent.email,
        role: matchedAgent.role,
        active: matchedAgent.active,
      };
    } catch (error) {
      const errorMessage = (error as Error).message;
      if (errorMessage.includes('401') || errorMessage.includes('403')) {
        throw new Error(
          'Authentication failed. Please check your API credentials and permissions.'
        );
      }

      if (errorMessage.includes('429')) {
        throw new Error(
          'Rate limit exceeded. Please wait a moment before trying again.'
        );
      }

      throw error;
    }
  },
});
