import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const schedulePost = createAction({
  auth: socialMediaStudioAuth,
  name: 'schedule_post',
  classification: 'WRITE',
  displayName: 'Schedule Post',
  description: 'Schedules or reschedules a post.',
  audience: 'both',
  aiMetadata: {
    description:
      'Schedule an existing post for future publishing. Accepts threadParts to set the chain at the same time and tiktok to set the TikTok privacy level and comment settings; a TikTok post with no privacy level is rejected. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'Post UUID',
    }),
    scheduledAt: Property.ShortText({
      displayName: 'Scheduled At',
      required: true,
      description: 'ISO date string (must be in the future)',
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
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'schedule_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
