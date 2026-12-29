import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionUtils } from '../common/utils';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

export const listDatabasesAction = createAction({
  auth: notionAuth,
  name: 'list_databases',
  classification: 'SEARCH',
  displayName: 'List Databases',
  description:
    'List the databases shared with your integration, newest edits first.',
  audience: 'human',
  aiMetadata: {
    description:
      'Lists Notion databases the connected account can access, sorted by last edited time. Use when an agent needs to discover available databases before querying or writing items; supports pagination via cursor. Idempotent read-only lookup.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['limit'],
    },
  ],
  props: {
    limit: Property.Number({
      displayName: 'Limit',
      description: 'How many databases to return, up to 100.',
      required: false,
      defaultValue: DEFAULT_LIMIT,
      display: 'stepper',
      min: 1,
      max: MAX_LIMIT,
      step: 1,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: "Next-page cursor from a previous run's output.",
      required: false,
      advanced: true,
    }),
  },
  async run(context) {
    const client = notionClient.create({ auth: context.auth });

    const limit = Math.min(
      Math.max(context.propsValue.limit ?? DEFAULT_LIMIT, 1),
      MAX_LIMIT
    );

    const response = await client.search({
      filter: {
        value: 'database',
        property: 'object',
      },
      page_size: limit,
      start_cursor: context.propsValue.cursor || undefined,
      sort: {
        direction: 'descending',
        timestamp: 'last_edited_time',
      },
    });

    const databases = notionUtils
      .toRecords({ results: response.results })
      .map((database) => ({
        id: database.id,
        title:
          database.title
            ?.map((item) => item.plain_text)
            .join('')
            .trim() || 'Untitled',
        url: database.url,
        createdTime: database.created_time,
        lastEditedTime: database.last_edited_time,
        archived: database.archived ?? false,
        icon:
          database.icon?.type === 'emoji'
            ? database.icon.emoji
            : database.icon?.type === 'external'
            ? database.icon.external?.url
            : database.icon?.type === 'file'
            ? database.icon.file?.url
            : undefined,
        cover:
          database.cover?.type === 'external'
            ? database.cover.external?.url
            : database.cover?.type === 'file'
            ? database.cover.file?.url
            : undefined,
        properties: Object.keys(database.properties ?? {}),
      }));

    return {
      success: true,
      data: databases,
      pagination: {
        hasMore: response.has_more,
        nextCursor: response.next_cursor,
        count: databases.length,
        limit,
      },
    };
  },
});
