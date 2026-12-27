import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import { findOrganizationOutputSchema } from '../output-schemas';

export const findOrganizationAction = createAction({
  auth: zendeskAuth,
  name: 'find-organization',
  outputSchema: findOrganizationOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Organizations',
  description: 'Search organizations by name, domain, external ID, or other criteria.',
  audience: 'human',
  aiMetadata: { description: 'Searches Zendesk organizations and returns matching records. A required search-type selector chooses the mode: match by name, domain, external ID, tag, or details, or pass a raw Zendesk search-syntax string via the Custom Query mode for arbitrary filters. Use to look up an organization or its ID before creating/updating tickets or users; results can be sorted by relevance, created, or updated date. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['search_type', 'search_info', 'name', 'domain', 'external_id', 'tag', 'details', 'custom_query'],
    },
  ],
  props: {
    search_type: Property.StaticDropdown({
      displayName: 'Search Type',
      required: true,
      options: {
        disabled: false,
        options: [
          { label: 'Name', value: 'name' },
          { label: 'Domain', value: 'domain' },
          { label: 'External ID', value: 'external_id' },
          { label: 'Tag', value: 'tag' },
          { label: 'Details', value: 'details' },
          { label: 'Custom Query', value: 'custom' },
        ],
      },
    }),
    search_info: Property.MarkDown({
      value: 'Fill only the field that matches Search Type.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Organization Name',
      placeholder: 'Acme Inc',
      required: false,
    }),
    domain: Property.ShortText({
      displayName: 'Domain',
      placeholder: 'example.com',
      required: false,
    }),
    external_id: Property.ShortText({
      displayName: 'External ID',
      required: false,
    }),
    tag: Property.ShortText({
      displayName: 'Tag',
      required: false,
    }),
    details: Property.ShortText({
      displayName: 'Details',
      description: "Words in the organization's details.",
      required: false,
    }),
    custom_query: Property.LongText({
      displayName: 'Custom Query',
      description: 'Zendesk search syntax. Used instead of the search fields above.',
      placeholder: 'type:organization domain:example.com',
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
      name,
      domain,
      external_id,
      tag,
      details,
      custom_query,
      sort_by,
      sort_order,
    } = propsValue;

    let query = 'type:organization';
    
    switch (search_type) {
      case 'name':
        if (!name) {
          throw new Error('Organization name is required when searching by name.');
        }
        query += ` name:"${name}"`;
        break;
      case 'domain':
        if (!domain) {
          throw new Error('Domain is required when searching by domain.');
        }
        query += ` domain:${domain}`;
        break;
      case 'external_id':
        if (!external_id) {
          throw new Error('External ID is required when searching by external ID.');
        }
        query += ` external_id:${external_id}`;
        break;
      case 'tag':
        if (!tag) {
          throw new Error('Tag is required when searching by tag.');
        }
        query += ` tags:${tag}`;
        break;
      case 'details':
        if (!details) {
          throw new Error('Details are required when searching by details.');
        }
        query += ` details:"${details}"`;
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

      const organizations = responseBody.results.filter(result => result.result_type === 'organization');

      return {
        success: true,
        message: `Found ${organizations.length} organization(s) matching the search criteria`,
        data: response.body,
        organizations,
        search_criteria: {
          type: search_type,
          query: query,
          sort_by: sort_by || 'relevance',
          sort_order: sort_order || 'desc',
        },
        total_count: responseBody.count,
        found_count: organizations.length,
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
          'Authentication failed or insufficient permissions. Please check your API credentials and permissions to search organizations.'
        );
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

      throw new Error(`Failed to search organizations: ${errorMessage}`);
    }
  },
});
