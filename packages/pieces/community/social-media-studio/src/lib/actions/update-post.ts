import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const updatePost = createAction({
  auth: socialMediaStudioAuth,
  name: 'update_post',
  classification: 'WRITE',
  displayName: 'Update Post',
  description: 'Changes the text, media or settings of a post.',
  audience: 'both',
  aiMetadata: {
    description:
      'Update an existing post. A scheduled post publishes the edited content at its scheduled time, and a new scheduledAt moves its publication. A post that was already published is changed in Social media studio only, not on the social network. Pass threadParts to replace the chain, or [] to drop it. Pass tiktok to change the TikTok privacy level or the comment, duet and stitch settings. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'Post UUID',
    }),
    text: Property.LongText({
      displayName: 'Text',
      required: false,
      description: 'Updated post content',
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
      description:
        'Updated YouTube video description. Omit to preserve it; an empty string clears it.',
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
    scheduledAt: Property.ShortText({
      displayName: 'Scheduled At',
      required: false,
      description: 'Updated ISO date for scheduling',
    }),
    metaData: Property.Json({
      displayName: 'Meta Data',
      required: false,
      description:
        'Updated metadata key-value pairs, merged into the stored ones. Required per platform: DEV_TO needs devToTitle (the article title, up to 128 characters not counting spaces; text is the Markdown body, at most 800 KB; optional devToTags, comma-separated, up to 4). DEV_TO cannot carry a video: a video post there publishes the article without the video and answers with a VIDEO_LEFT_OUT warning. PINTEREST needs boardId (from "List Pinterest Boards"). WORDPRESS needs wpTitle.',
    }),
    postType: Property.StaticDropdown({
      displayName: 'Post Type',
      required: false,
      description: 'Updated post type',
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
      tool: 'update_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
