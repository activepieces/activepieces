import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getMediaRules = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_media_rules',
  classification: 'READ',
  displayName: 'Get Media Rules',
  description: 'Returns the media rules of each platform and post type.',
  audience: 'both',
  aiMetadata: {
    description:
      'Return the full media rules table this workspace enforces: accepted MIME types, byte caps, attachment counts, duration, pixel bounds, aspect-ratio ranges, video codecs and frame-rate caps, per platform and post type. Use it to choose a destination or to generate media at the right size in the first place; use "Check Media Compatibility" to check one specific file.',
    idempotent: true,
  },
  props: {
    socialMedia: Property.StaticDropdown({
      displayName: 'Social Media',
      required: false,
      description: 'Limit the answer to one platform',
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
    postType: Property.StaticDropdown({
      displayName: 'Post Type',
      required: false,
      description: 'Limit the answer to one post type; requires socialMedia',
      options: {
        options: [
          { label: 'Text', value: 'TEXT' },
          { label: 'Image', value: 'IMAGE' },
          { label: 'Multiple images', value: 'MULTIPLE_IMAGES' },
          { label: 'Video', value: 'VIDEO' },
          { label: 'Carousel', value: 'CAROUSEL' },
          { label: 'Reel', value: 'REEL' },
          { label: 'Story', value: 'STORY' },
        ],
      },
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_media_rules',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
