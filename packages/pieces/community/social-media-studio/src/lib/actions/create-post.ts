import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const createPost = createAction({
  auth: socialMediaStudioAuth,
  name: 'create_post',
  classification: 'WRITE',
  displayName: 'Create Post',
  description: 'Creates a post that publishes now or at a future time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a text, image, or video post with uploaded media file IDs. Omitting scheduledAt publishes immediately. A DEV_TO post requires metaData.devToTitle; ask the user for the article title if they have not given one. A GOOGLE_MY_BUSINESS post requires metaData.gmbLocationId, a location id from "List Google Business Profile Locations" (ask the user which location when the account has several).',
    idempotent: false,
  },
  props: {
    text: Property.LongText({
      displayName: 'Text',
      required: true,
      description:
        "Post content text. With threadParts, this is the head post of the chain. Held to the platform's caption limit (see metaData). On YOUTUBE it is the video title (at most 100 characters) unless metaData.title is set.",
    }),
    socialMedia: Property.StaticDropdown({
      displayName: 'Social Media',
      required: true,
      description: 'Target social media platform',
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
    description: Property.LongText({
      displayName: 'Description',
      required: false,
      description:
        'YouTube video description (at most 5000 bytes), separate from the title. An empty string clears it.',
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
        'Platform-specific publishing options. Required per platform: DEV_TO needs devToTitle (the article title, up to 128 characters not counting spaces; text is the Markdown body, at most 800 KB; optional devToTags, comma-separated, up to 4). DEV_TO cannot carry a video: a video post there publishes the article without the video and answers with a VIDEO_LEFT_OUT warning. PINTEREST needs boardId (from "List Pinterest Boards"). WORDPRESS needs wpTitle.',
    }),
    postType: Property.StaticDropdown({
      displayName: 'Post Type',
      required: false,
      description:
        'Post type (default: TEXT). Match the media: one video is VIDEO (or REEL), one picture IMAGE, several pictures MULTIPLE_IMAGES (CAROUSEL on Instagram, Threads and LinkedIn). Pictures and videos together only as an Instagram or Threads CAROUSEL; other platforms cannot mix them (MIXED_MEDIA), so post the video separately.',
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
    scheduledAt: Property.ShortText({
      displayName: 'Scheduled At',
      required: false,
      description: 'ISO date string for scheduling (must be future)',
    }),
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: false,
      description:
        'Social account to post from — accepts either the platform accountId or the account UUID from "List Connected Accounts". Optional when exactly one account is connected for the platform.',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'create_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
