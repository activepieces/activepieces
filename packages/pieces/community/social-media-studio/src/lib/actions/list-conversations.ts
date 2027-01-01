import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listConversations = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_conversations',
  classification: 'SEARCH',
  displayName: 'List Conversations',
  description: 'Returns inbox conversations and comment threads.',
  audience: 'both',
  aiMetadata: {
    description:
      'List inbox conversations (DMs) and comment conversations of every connected account, newest activity first: who wrote, the last message, unread and resolved state, the assignee, the post a comment is on, and whether a reply can be sent now. Read one with "Get Conversation Messages".',
    idempotent: true,
  },
  props: {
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
    unread: Property.Checkbox({
      displayName: 'Unread',
      required: false,
      description: 'true: unread only. false: read only.',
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
    replyWindow: Property.StaticDropdown({
      displayName: 'Reply Window',
      required: false,
      description:
        'WhatsApp, Facebook and Instagram DMs whose 24-hour reply window is open, or closes within 2 hours.',
      options: {
        options: [
          { label: 'Open', value: 'open' },
          { label: 'Closing', value: 'closing' },
        ],
      },
    }),
    search: Property.ShortText({
      displayName: 'Search',
      required: false,
      description:
        'Name of the person or account, platform, or last message text.',
    }),
    page: Property.Number({
      displayName: 'Page',
      required: false,
      description: 'Page number (default 1)',
    }),
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      description: 'Conversations per page (default 20)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_conversations',
      values: context.propsValue,
      nullable: [],
      list: 'conversations',
    });
  },
});
