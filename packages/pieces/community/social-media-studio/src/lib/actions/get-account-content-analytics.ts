import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const getAccountContentAnalytics = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_account_content_analytics',
  classification: 'READ',
  displayName: 'Get Account Content Analytics',
  description: 'Returns the numbers of each post or video of one account.',
  audience: 'both',
  aiMetadata: {
    description:
      'One account\'s posts, videos, stories or pins with each one\'s metrics, read from its platform. kind: Facebook posts or videos; Instagram posts or stories; LinkedIn Page posts; YouTube videos; X posts; Pinterest pins, top_pins or top_video_pins. For TikTok, Bluesky, Mastodon and LinkedIn profiles use "Get Top Posts" with accountId. Google Business Profile has no per-post insights (Google gives none): use "Get Account Analytics" for its locations.',
    idempotent: true,
  },
  props: {
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: true,
      description: 'Social account id from "List Connected Accounts"',
    }),
    kind: Property.StaticDropdown({
      displayName: 'Kind',
      required: false,
      description:
        "What to list (default: the platform's main kind, posts, videos on YouTube or pins on Pinterest)",
      options: {
        options: [
          { label: 'Posts', value: 'posts' },
          { label: 'Videos', value: 'videos' },
          { label: 'Stories', value: 'stories' },
          { label: 'Pins', value: 'pins' },
          { label: 'Top pins', value: 'top_pins' },
          { label: 'Top video pins', value: 'top_video_pins' },
        ],
      },
    }),
    sortBy: Property.StaticDropdown({
      displayName: 'Sort by',
      required: false,
      description:
        'Pinterest top_pins and top_video_pins only: the metric to rank by',
      options: {
        options: [
          { label: 'Impression', value: 'IMPRESSION' },
          { label: 'Engagement', value: 'ENGAGEMENT' },
          { label: 'Outbound click', value: 'OUTBOUND_CLICK' },
          { label: 'Pin click', value: 'PIN_CLICK' },
          { label: 'Save', value: 'SAVE' },
        ],
      },
    }),
    days: Property.Number({
      displayName: 'Days',
      required: false,
      description:
        'How many days back from today (default 30, at most 90). Ignored when startDate and endDate are sent.',
    }),
    startDate: Property.ShortText({
      displayName: 'Start Date',
      required: false,
      description: 'First day, YYYY-MM-DD (with endDate)',
    }),
    endDate: Property.ShortText({
      displayName: 'End Date',
      required: false,
      description: 'Last day, YYYY-MM-DD (with startDate)',
    }),
    timezone: Property.ShortText({
      displayName: 'Timezone',
      required: false,
      description:
        'IANA time zone for the days, such as Asia/Dhaka (default UTC)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_account_content_analytics',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
