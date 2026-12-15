import { createAction, Property } from '@activepieces/pieces-framework';
import { denserAiAuth } from '../common/auth';
import { denserAiClient } from '../common/client';

const MAX_RANGE_MS = 90 * 24 * 60 * 60 * 1000;

function optionalDropdown(value: string | undefined): string | undefined {
  return value && value !== 'any' ? value : undefined;
}

function toIso({ value, label }: { value: string | undefined; label: string }): string | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    throw new Error(`${label} is not a valid date. Use an ISO 8601 date such as 2026-11-01T00:00:00Z.`);
  }
  return new Date(parsed).toISOString();
}

function checkRange({ after, before }: { after: string | undefined; before: string | undefined }): void {
  if (after === undefined && before === undefined) {
    return;
  }
  const start = after === undefined ? undefined : Date.parse(after);
  const end = before === undefined ? Date.now() : Date.parse(before);
  if (start !== undefined && start > end) {
    throw new Error(
      before === undefined
        ? 'Created After cannot be in the future.'
        : 'Created After must be earlier than Created Before.',
    );
  }
  if (start !== undefined && before !== undefined && end - start > MAX_RANGE_MS) {
    throw new Error('Denser.ai allows a date range of at most 90 days between Created After and Created Before.');
  }
}

function toLimit(value: number | undefined): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new Error('Limit must be a whole number from 1 to 100.');
  }
  return value;
}

export const listConversations = createAction({
  auth: denserAiAuth,
  name: 'list_conversations',
  displayName: 'List Conversations',
  description:
    'Lists conversations of your Denser.ai chatbot, with filters and cursor pagination. Does not use query quota.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists conversations of the connected Denser.ai chatbot, newest first by default, filtered by user ID, status, client type, creation date range (at most 90 days) or title text. Returns conversations with id, title, status, user ID and last message, plus next_cursor and has_more; pass next_cursor as cursor to get the next page. Use it to find a conversation id to continue with Ask Chatbot. Read-only and does not use query quota.',
    idempotent: true,
  },
  props: {
    userId: Property.ShortText({
      displayName: 'User ID',
      description: 'Only conversations of this user ID.',
      required: false,
    }),
    status: Property.StaticDropdown<string>({
      displayName: 'Status',
      required: false,
      defaultValue: 'any',
      options: {
        options: [
          { label: 'Any', value: 'any' },
          { label: 'Active', value: 'active' },
          { label: 'Closed', value: 'closed' },
          { label: 'Archived', value: 'archived' },
        ],
      },
    }),
    clientType: Property.StaticDropdown<string>({
      displayName: 'Client Type',
      required: false,
      defaultValue: 'any',
      options: {
        options: [
          { label: 'Any', value: 'any' },
          { label: 'Anonymous', value: 'anonymous' },
          { label: 'Registered', value: 'registered' },
          { label: 'Lead', value: 'lead' },
          { label: 'API (Process Input Text and Ask Chatbot)', value: 'api' },
        ],
      },
    }),
    createdAfter: Property.DateTime({
      displayName: 'Created After',
      description: 'Only conversations created after this time. With Created Before, the range can be at most 90 days.',
      required: false,
    }),
    createdBefore: Property.DateTime({
      displayName: 'Created Before',
      description: 'Only conversations created before this time.',
      required: false,
    }),
    titleSearch: Property.ShortText({
      displayName: 'Title Contains',
      description: 'Only conversations whose title contains this text.',
      required: false,
    }),
    sortBy: Property.StaticDropdown<string>({
      displayName: 'Sort By',
      required: false,
      defaultValue: 'updatedAt',
      options: {
        options: [
          { label: 'Last updated', value: 'updatedAt' },
          { label: 'Created', value: 'createdAt' },
        ],
      },
    }),
    sortOrder: Property.StaticDropdown<string>({
      displayName: 'Sort Order',
      required: false,
      defaultValue: 'desc',
      options: {
        options: [
          { label: 'Newest first', value: 'desc' },
          { label: 'Oldest first', value: 'asc' },
        ],
      },
    }),
    includeMessages: Property.Checkbox({
      displayName: 'Include Messages',
      description: 'Include the full message history of each conversation.',
      required: false,
      defaultValue: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Conversations per page, 1 to 100. Default 20.',
      required: false,
      defaultValue: 20,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: 'The next_cursor value from a previous call, to get the next page.',
      required: false,
    }),
  },
  outputSchema: {
    fields: [
      {
        key: 'conversations',
        label: 'Conversations',
        labelKey: 'title',
        listItems: [
          { key: 'id', label: 'Conversation ID' },
          { key: 'title', label: 'Title' },
          { key: 'status', label: 'Status' },
          { key: 'clientType', label: 'Client Type' },
          { key: 'userId', label: 'User ID' },
          { key: 'currentAgent', label: 'Current Agent' },
          { key: 'createdAt', label: 'Created At', format: 'datetime' },
          { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
          {
            key: 'lastMessage',
            label: 'Last Message',
            children: [
              { key: 'content', label: 'Content' },
              { key: 'role', label: 'Role' },
              { key: 'createdAt', label: 'Created At', format: 'datetime' },
            ],
          },
          {
            key: 'messages',
            label: 'Messages',
            listItems: [
              { key: 'id', label: 'Message ID' },
              { key: 'role', label: 'Role' },
              { key: 'content', label: 'Content' },
              { key: 'createdAt', label: 'Created At', format: 'datetime' },
              { key: 'userFeedback', label: 'User Feedback' },
            ],
          },
        ],
      },
      { key: 'next_cursor', label: 'Next Cursor' },
      { key: 'has_more', label: 'Has More', format: 'boolean' },
    ],
  },
  async run(context) {
    const p = context.propsValue;
    const createdAfter = toIso({ value: p.createdAfter, label: 'Created After' });
    const createdBefore = toIso({ value: p.createdBefore, label: 'Created Before' });
    checkRange({ after: createdAfter, before: createdBefore });
    const { apiKey, chatbotId } = context.auth.props;
    return denserAiClient.listConversations({
      auth: { apiKey, chatbotId },
      filters: {
        userId: p.userId?.trim() || undefined,
        status: optionalDropdown(p.status ?? undefined),
        clientType: optionalDropdown(p.clientType ?? undefined),
        createdAfter,
        createdBefore,
        titleSearch: p.titleSearch?.trim() || undefined,
        sortBy: p.sortBy ?? undefined,
        sortOrder: p.sortOrder ?? undefined,
        includeMessages: p.includeMessages ?? false,
        limit: toLimit(p.limit ?? undefined),
        cursor: p.cursor?.trim() || undefined,
      },
    });
  },
});
