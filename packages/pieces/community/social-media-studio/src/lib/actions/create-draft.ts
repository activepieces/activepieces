import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const createDraft = createAction({
  auth: socialMediaStudioAuth,
  name: 'create_draft',
  classification: 'WRITE',
  displayName: 'Create Draft',
  description: 'Saves a draft that the team can finish and publish later.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new draft post. An X thread drafted here converts to a real thread with "Publish or Schedule a Draft". A TikTok draft may be saved without a privacy level; "Publish or Schedule a Draft" then requires one. Snapchat is not supported in this posting connector release.',
    idempotent: false,
  },
  props: {
    text: Property.LongText({
      displayName: 'Text',
      required: false,
      description: 'Draft content text',
    }),
    fileIds: Property.Array({
      displayName: 'File IDs',
      required: false,
      description:
        'Ordered media library file IDs from "Reserve Media Upload" or "List Media Files". Upload the actual bytes with HTTP PUT first. Use a matching postType. On update, replaces all attachments; [] clears them.',
    }),
    threadParts: Property.Json({
      displayName: 'Thread Parts',
      required: false,
      description:
        "A multi-post chain: the posts that follow the head post, in order. Supported platforms only: TWITTER, THREADS, BLUESKY, MASTODON. The post's own `text` is the head post, so threadParts[0] is the FIRST REPLY, not the head. A 3-post chain is text plus 2 thread parts. Limits: 24 parts everywhere, and per platform TWITTER 280 characters / 20 media, THREADS 500 characters / 20 media, BLUESKY 300 graphemes / 4 media, MASTODON 500 characters / 4 media.",
    }),
    firstComment: Property.ShortText({
      displayName: 'First Comment',
      required: false,
      description:
        'One comment posted automatically under the post right after it publishes — usually hashtags or a link. Supported platforms only: FACEBOOK, INSTAGRAM, TWITTER, YOUTUBE, BLUESKY, MASTODON. Per-platform character limits: FACEBOOK 8000, INSTAGRAM 2200, TWITTER 280, YOUTUBE 10000, BLUESKY 300, MASTODON 500. Over the limit is a 400.',
    }),
    tiktok: Property.Json({
      displayName: 'TikTok',
      required: false,
      description:
        'TikTok only: the publishing options TikTok requires. TikTok rejects a post that has no privacy level, so this object is required on every TikTok post. privacyLevel is limited to the values "Get TikTok Creator Info" returns in privacy_level_options for the account (a private account cannot use PUBLIC_TO_EVERYONE). Duet and stitch default to on. Any non-TikTok target rejects this field with an error.',
    }),
    metaData: Property.Json({
      displayName: 'Meta Data',
      required: false,
      description:
        'Platform-specific publishing options. A draft may be saved without them; "Publish or Schedule a Draft" checks them. Required per platform: DEV_TO needs devToTitle (the article title, up to 128 characters not counting spaces; text is the Markdown body, at most 800 KB; optional devToTags, comma-separated, up to 4). DEV_TO cannot carry a video: a video post there publishes the article without the video and answers with a VIDEO_LEFT_OUT warning.',
    }),
    title: Property.ShortText({
      displayName: 'Title',
      required: false,
      description: 'Draft title',
    }),
    socialMedia: Property.StaticDropdown({
      displayName: 'Social Media',
      required: false,
      description: 'Target platform',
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
      description: 'Post type (default: TEXT)',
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
    description: Property.LongText({
      displayName: 'Description',
      required: false,
      description: 'Draft description',
    }),
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: false,
      description: 'Social account ID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'create_draft',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
