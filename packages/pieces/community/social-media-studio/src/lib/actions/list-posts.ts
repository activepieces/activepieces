import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listPosts = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_posts',
  classification: 'SEARCH',
  displayName: 'List Posts',
  description: 'Returns posts by status and platform.',
  audience: 'both',
  aiMetadata: {
    description:
      'List scheduled/published posts in your workspace. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    page: Property.Number({
      displayName: 'Page',
      required: false,
      description: 'Page number (default: 1)',
    }),
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      description: 'Items per page (max 100, default: 20)',
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      description: 'Filter by post status',
      options: {
        options: [
          { label: 'Posted', value: 'POSTED' },
          { label: 'Scheduled', value: 'SCHEDULED' },
          { label: 'Pending', value: 'PENDING' },
          { label: 'Failed', value: 'FAILED' },
          { label: 'Pending approval', value: 'PENDING_APPROVAL' },
          { label: 'Rejected', value: 'REJECTED' },
        ],
      },
    }),
    socialMedia: Property.StaticDropdown({
      displayName: 'Social Media',
      required: false,
      description: 'Filter by platform',
      options: {
        options: [
          { label: 'Twitter', value: 'TWITTER' },
          { label: 'Instagram', value: 'INSTAGRAM' },
          { label: 'Linkedin', value: 'LINKEDIN' },
          { label: 'Linkedin page', value: 'LINKEDIN_PAGE' },
          { label: 'Facebook', value: 'FACEBOOK' },
          { label: 'Tiktok', value: 'TIKTOK' },
          { label: 'Youtube', value: 'YOUTUBE' },
          { label: 'Threads', value: 'THREADS' },
          { label: 'Whatsapp', value: 'WHATSAPP' },
          { label: 'Dribbble', value: 'DRIBBBLE' },
          { label: 'Pinterest', value: 'PINTEREST' },
          { label: 'Bluesky', value: 'BLUESKY' },
          { label: 'Mastodon', value: 'MASTODON' },
          { label: 'Google my business', value: 'GOOGLE_MY_BUSINESS' },
          { label: 'Wordpress', value: 'WORDPRESS' },
          { label: 'Dev to', value: 'DEV_TO' },
          { label: 'Telegram', value: 'TELEGRAM' },
          { label: 'Discord', value: 'DISCORD' },
          { label: 'Slack', value: 'SLACK' },
        ],
      },
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_posts',
      values: context.propsValue,
      nullable: [],
      list: 'posts',
    });
  },
});
