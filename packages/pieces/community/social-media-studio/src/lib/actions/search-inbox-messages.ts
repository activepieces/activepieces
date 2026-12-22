import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const searchInboxMessages = createAction({
  auth: socialMediaStudioAuth,
  name: 'search_inbox_messages',
  classification: 'SEARCH',
  displayName: 'Search Messages',
  description: 'Searches the text of inbox messages and comments.',
  audience: 'both',
  aiMetadata: {
    description:
      'Find messages and comments whose text holds every word of the query (each word as a prefix), newest first. Each result names its conversation; open it with "Get Conversation Messages".',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      required: true,
      description: 'Words to find (at least 2 letters or digits).',
    }),
    kind: Property.StaticDropdown({
      displayName: 'Kind',
      required: false,
      description:
        'inbox: direct messages. comments: comments, mentions and shares (Google Business Profile reviews, Facebook recommendations and WordPress site comments too). all (default): both.',
      options: {
        options: [
          { label: 'Inbox', value: 'inbox' },
          { label: 'Comments', value: 'comments' },
          { label: 'All', value: 'all' },
        ],
      },
    }),
    platforms: Property.StaticMultiSelectDropdown({
      displayName: 'Platforms',
      required: false,
      description: 'Only these platforms.',
      options: {
        options: [
          { label: 'Facebook', value: 'FACEBOOK' },
          { label: 'Instagram', value: 'INSTAGRAM' },
          { label: 'Whatsapp', value: 'WHATSAPP' },
          { label: 'Twitter', value: 'TWITTER' },
          { label: 'Linkedin page', value: 'LINKEDIN_PAGE' },
          { label: 'Tiktok', value: 'TIKTOK' },
          { label: 'Youtube', value: 'YOUTUBE' },
          { label: 'Threads', value: 'THREADS' },
          { label: 'Bluesky', value: 'BLUESKY' },
          { label: 'Mastodon', value: 'MASTODON' },
          { label: 'Google my business', value: 'GOOGLE_MY_BUSINESS' },
          { label: 'Wordpress', value: 'WORDPRESS' },
          { label: 'Telegram', value: 'TELEGRAM' },
          { label: 'Discord', value: 'DISCORD' },
          { label: 'Slack', value: 'SLACK' },
        ],
      },
    }),
    accountIds: socialMediaStudioProps.accounts({
      displayName: 'Account IDs',
      required: false,
      description:
        'Only these connected accounts (ids from "List Connected Accounts").',
    }),
    view: Property.StaticDropdown({
      displayName: 'View',
      required: false,
      description:
        'inbox (default): not archived. archive: archived only. all: both.',
      options: {
        options: [
          { label: 'Inbox', value: 'inbox' },
          { label: 'Archive', value: 'archive' },
          { label: 'All', value: 'all' },
        ],
      },
    }),
    unread: Property.Checkbox({
      displayName: 'Unread',
      required: false,
      description: 'true: unread conversations only. false: read only.',
    }),
    assignee: Property.StaticDropdown({
      displayName: 'Assignee',
      required: false,
      description:
        'me: assigned to you. unassigned: assigned to nobody. all (default).',
      options: {
        options: [
          { label: 'Me', value: 'me' },
          { label: 'Unassigned', value: 'unassigned' },
          { label: 'All', value: 'all' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      description: 'Results per page (default 20).',
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      required: false,
      description: 'nextCursor of the previous page.',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'search_inbox_messages',
      values: context.propsValue,
      nullable: [],
      list: 'results',
    });
  },
});
