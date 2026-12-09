import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import { isEmpty } from '@activepieces/pieces-framework';
import dayjs from 'dayjs'
import { findTicketsOutputSchema } from '../output-schemas';

export const findTicketsAction = createAction({
  auth: zendeskAuth,
  name: 'find-tickets',
  outputSchema: findTicketsOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Tickets',
  description: 'Search tickets by ID, field, or content.',
  audience: 'human',
  aiMetadata: { description: 'Searches Zendesk tickets and returns matching records. A required search-type selector chooses the mode: match by ticket ID, status, priority, type, tag, requester or assignee email, subject/content text, or pass a raw Zendesk search-syntax string via the Custom Query mode. Optional date-time filters narrow by created/updated/solved/due date with comparison operators. Use to locate tickets or a ticket ID before commenting or updating; results can be sorted. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['search_type', 'search_info', 'ticket_id', 'status', 'priority', 'ticket_type', 'tag', 'requester_email', 'assignee_email', 'content', 'custom_query'],
    },
  ],
  props: {
    search_type: Property.StaticDropdown({
      displayName: 'Search Type',
      required: true,
      options: {
        disabled: false,
        options: [
          { label: 'Ticket ID', value: 'id' },
          { label: 'Status', value: 'status' },
          { label: 'Priority', value: 'priority' },
          { label: 'Type', value: 'type' },
          { label: 'Tag', value: 'tag' },
          { label: 'Requester Email', value: 'requester' },
          { label: 'Assignee Email', value: 'assignee' },
          { label: 'Subject or Content', value: 'content' },
          { label: 'Custom Query', value: 'custom' },
        ],
      },
    }),
    search_info: Property.MarkDown({
      value: 'Fill only the field that matches Search Type.',
      variant: MarkdownVariant.INFO,
    }),
    ticket_id: Property.ShortText({
      displayName: 'Ticket ID',
      placeholder: '12345',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        options: [
          { label: 'New', value: 'new' },
          { label: 'Open', value: 'open' },
          { label: 'Pending', value: 'pending' },
          { label: 'Hold', value: 'hold' },
          { label: 'Solved', value: 'solved' },
          { label: 'Closed', value: 'closed' },
        ],
      },
    }),
    priority: Property.StaticDropdown({
      displayName: 'Priority',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        options: [
          { label: 'Low', value: 'low' },
          { label: 'Normal', value: 'normal' },
          { label: 'High', value: 'high' },
          { label: 'Urgent', value: 'urgent' },
        ],
      },
    }),
    ticket_type: Property.StaticDropdown({
      displayName: 'Type',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        options: [
          { label: 'Problem', value: 'problem' },
          { label: 'Incident', value: 'incident' },
          { label: 'Question', value: 'question' },
          { label: 'Task', value: 'task' },
        ],
      },
    }),
    tag: Property.ShortText({
      displayName: 'Tag',
      placeholder: 'vip',
      width: 'half',
      required: false,
    }),
    requester_email: Property.ShortText({
      displayName: 'Requester Email',
      placeholder: 'name@example.com',
      required: false,
    }),
    assignee_email: Property.ShortText({
      displayName: 'Assignee Email',
      placeholder: 'name@example.com',
      required: false,
    }),
    content: Property.ShortText({
      displayName: 'Content',
      description: "Words in the subject or comments.",
      required: false,
    }),
    custom_query: Property.LongText({
      displayName: 'Custom Query',
      description: 'Zendesk search syntax. Used instead of the search fields above.',
      placeholder: 'type:ticket status:open priority:high',
      required: false,
    }),
    timeFilter: Property.Array({
      displayName: 'Date Filters',
      description: 'Optional rows that narrow results by date.',
      required: false,
      properties: {
        field: Property.StaticDropdown({
          displayName: 'Date Field',
          required: true,
          options: {
            disabled: false,
            options: [
              {
                label: 'Created At',
                value: 'created',
              },
              { label: 'Updated At', value: 'updated' },
              { label: 'Solved At', value: 'solved' },
              { label: 'Due Date', value: 'due_date' },
            ],
          },
        }),
        operator: Property.StaticDropdown({
          displayName: 'Operator',
          required: true,
          options: {
            disabled: false,
            options: [
              { label: 'On', value: ':' },
              { label: 'After', value: '>' },
              { label: 'Before', value: '<' },
              { label: 'On or After', value: '>=' },
              { label: 'On or Before', value: '<=' },
            ],
          },
        }),
        fieldValue: Property.DateTime({
          displayName: 'Date',
          required: true,
        }),
      },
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
          { label: 'Priority', value: 'priority' },
          { label: 'Status', value: 'status' },
          { label: 'Ticket Type', value: 'ticket_type' },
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
      ticket_id,
      status,
      priority,
      ticket_type,
      tag,
      requester_email,
      assignee_email,
      content,
      custom_query,
      sort_by,
      sort_order,
    } = propsValue;
    const dateTimeFilterProp =
      (propsValue.timeFilter as Array<DateTimeFilterProp>) ?? [];

    let query = 'type:ticket';

    // https://support.zendesk.com/hc/en-us/articles/4408886879258-Zendesk-Support-search-reference
    switch (search_type) {
      case 'id':
        if (!ticket_id) {
          throw new Error('Ticket ID is required when searching by ID.');
        }
        query += ` ${ticket_id}`;
        break;
      case 'status':
        if (!status) {
          throw new Error('Status is required when searching by status.');
        }
        query += ` status:${status}`;
        break;
      case 'priority':
        if (!priority) {
          throw new Error('Priority is required when searching by priority.');
        }
        query += ` priority:${priority}`;
        break;
      case 'type':
        if (!ticket_type) {
          throw new Error('Type is required when searching by type.');
        }
        query += ` ticket_type:${ticket_type}`;
        break;
      case 'tag':
        if (!tag) {
          throw new Error('Tag is required when searching by tag.');
        }
        query += ` tags:${tag}`;
        break;
      case 'requester':
        if (!requester_email) {
          throw new Error(
            'Requester email is required when searching by requester.'
          );
        }
        query += ` requester:${requester_email}`;
        break;
      case 'assignee':
        if (!assignee_email) {
          throw new Error(
            'Assignee email is required when searching by assignee.'
          );
        }
        query += ` assignee:${assignee_email}`;
        break;
      case 'content':
        if (!content) {
          throw new Error('Content is required when searching by content.');
        }
        query += ` ${content}`;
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

    if(!isEmpty(dateTimeFilterProp))
    {
      query+=  `  ${dateTimeFilterProp.map(c => `${c.field}${c.operator}${dayjs(c.fieldValue).format("YYYY-MM-DD")}`).join(" ")}`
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

      const tickets = responseBody.results.filter(
        (result) => result.result_type === 'ticket'
      );

      return {
        success: true,
        message: `Found ${tickets.length} ticket(s) matching the search criteria`,
        data: response.body,
        tickets,
        search_criteria: {
          type: search_type,
          query: query,
          sort_by: sort_by || 'relevance',
          sort_order: sort_order || 'desc',
        },
        total_count: responseBody.count,
        found_count: tickets.length,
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
          'Authentication failed or insufficient permissions. Please check your API credentials and permissions to search tickets.'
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

      throw new Error(`Failed to search tickets: ${errorMessage}`);
    }
  },
});

type DateTimeFilterProp = {
  field: string;
  operator: string;
  fieldValue: string;
};
