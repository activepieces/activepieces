import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import { findUserOutputSchema } from '../output-schemas';

export const findUserAction = createAction({
  auth: zendeskAuth,
  name: 'find-user',
  outputSchema: findUserOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Users',
  description: 'Search users by email, name, role, or other criteria.',
  audience: 'human',
  aiMetadata: { description: 'Searches Zendesk users and returns matching records. A required search-type selector chooses the mode: match by email, name, role, organization, tag, or external ID, or pass a raw Zendesk search-syntax string via the Custom Query mode. Use to look up a user or resolve their ID before assigning tickets or adding comments; no matches returns an empty result set rather than an error. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['search_type', 'search_info', 'email', 'name', 'role', 'organization', 'tag', 'external_id', 'custom_query'],
    },
  ],
  props: {
    search_type: Property.StaticDropdown({
      displayName: 'Search Type',
      required: true,
      options: {
        disabled: false,
        options: [
          { label: 'Email', value: 'email' },
          { label: 'Name', value: 'name' },
          { label: 'Role', value: 'role' },
          { label: 'Organization', value: 'organization' },
          { label: 'Tag', value: 'tag' },
          { label: 'External ID', value: 'external_id' },
          { label: 'Custom Query', value: 'custom' },
        ],
      },
    }),
    search_info: Property.MarkDown({
      value: 'Fill only the field that matches Search Type.',
      variant: MarkdownVariant.INFO,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'name@example.com',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'Jane Doe',
      required: false,
    }),
    role: Property.StaticDropdown({
      displayName: 'Role',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'End User', value: 'end-user' },
          { label: 'Agent', value: 'agent' },
          { label: 'Admin', value: 'admin' },
        ],
      },
    }),
    organization: Property.ShortText({
      displayName: 'Organization',
      description: "Organization name.",
      placeholder: 'Acme Inc',
      required: false,
    }),
    tag: Property.ShortText({
      displayName: 'Tag',
      required: false,
    }),
    external_id: Property.ShortText({
      displayName: 'External ID',
      required: false,
    }),
    custom_query: Property.LongText({
      displayName: 'Custom Query',
      description: 'Zendesk search syntax. Used instead of the search fields above.',
      placeholder: 'type:user role:agent',
      required: false,
    }),
    sort_by: Property.StaticDropdown({
      displayName: 'Sort By',
      required: false,
      options: {
        disabled: false,
        placeholder: 'Relevance',
        options: [
          { label: 'Relevance', value: 'relevance' },
          { label: 'Created Date', value: 'created_at' },
          { label: 'Updated Date', value: 'updated_at' },
        ],
      },
    }),
    sort_order: Property.StaticDropdown({
      displayName: 'Sort Order',
      required: false,
      options: {
        disabled: false,
        placeholder: 'Descending',
        options: [
          { label: 'Descending', value: 'desc' },
          { label: 'Ascending', value: 'asc' },
        ],
      },
    }),
  },
  async run({ propsValue, auth }) {
    const authentication = auth;
    const {
      search_type,
      email,
      name,
      role,
      organization,
      tag,
      external_id,
      custom_query,
      sort_by,
      sort_order,
    } = propsValue;

    let query = 'type:user';

    switch (search_type) {
      case 'email':
        if (!email) {
          throw new Error('Email address is required when searching by email.');
        }
        query += ` email:${email}`;
        break;
      case 'name':
        if (!name) {
          throw new Error('Name is required when searching by name.');
        }
        query += ` name:"${name}"`;
        break;
      case 'role':
        if (!role) {
          throw new Error('Role is required when searching by role.');
        }
        query += ` role:${role}`;
        break;
      case 'organization':
        if (!organization) {
          throw new Error(
            'Organization is required when searching by organization.'
          );
        }
        query += ` organization:"${organization}"`;
        break;
      case 'tag':
        if (!tag) {
          throw new Error('Tag is required when searching by tag.');
        }
        query += ` tags:${tag}`;
        break;
      case 'external_id':
        if (!external_id) {
          throw new Error(
            'External ID is required when searching by external ID.'
          );
        }
        query += ` external_id:${external_id}`;
        break;
      case 'custom':
        if (!custom_query) {
          throw new Error('Custom query is required when using custom search.');
        }
        query = custom_query;
        break;
      default:
        throw new Error('Invalid search type selected.');
    }

    const searchParams = new URLSearchParams();
    searchParams.append('query', query);

    if (sort_by && sort_by !== 'relevance') {
      searchParams.append('sort_by', sort_by);
    }

    if (sort_order) {
      searchParams.append('sort_order', sort_order);
    }

    try {
      const response = await httpClient.sendRequest({
        url: `${getZendeskBaseUrl(authentication)}/search.json?${searchParams.toString()}`,
        method: HttpMethod.GET,
        authentication: getZendeskAuthentication(authentication),
      });

      const responseBody = response.body as {
        results: Array<Record<string, unknown>>;
        count: number;
        next_page?: string;
        previous_page?: string;
        facets?: unknown;
      };

      const users = responseBody.results.filter(
        (result) => result.result_type === 'user'
      );

      return {
        success: true,
        message: `Found ${users.length} user(s) matching the search criteria`,
        data: response.body,
        users,
        search_criteria: {
          type: search_type,
          query: query,
          sort_by: sort_by || 'relevance',
          sort_order: sort_order || 'desc',
        },
        total_count: responseBody.count,
        found_count: users.length,
        has_more: !!responseBody.next_page,
      };
    } catch (error) {
      const errorMessage = (error as Error).message;
      if (errorMessage.includes('400')) {
        throw new Error(
          'Invalid search query. Please check your search parameters and try again.'
        );
      }

      if (errorMessage.includes('401') || errorMessage.includes('403')) {
        throw new Error(
          'Authentication failed or insufficient permissions. Please check your API credentials and permissions to search users.'
        );
      }

      if (errorMessage.includes('404')) {
        return {
          success: true,
          message: 'No users found matching the search criteria',
          data: { results: [], count: 0 },
          users: [],
          search_criteria: {
            type: search_type,
            query: query,
            sort_by: sort_by || 'relevance',
            sort_order: sort_order || 'desc',
          },
          total_count: 0,
          found_count: 0,
          has_more: false,
        };
      }

      if (errorMessage.includes('422')) {
        throw new Error(
          'Search query validation error. Please check your search syntax and parameters.'
        );
      }

      if (errorMessage.includes('429')) {
        throw new Error(
          'Rate limit exceeded. Please wait a moment before trying again.'
        );
      }

      throw new Error(`Failed to search users: ${errorMessage}`);
    }
  },
});
