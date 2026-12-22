import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const getTopPosts = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_top_posts',
  classification: 'READ',
  displayName: 'Get Top Posts',
  description: 'Returns the posts with the most engagement over a period.',
  audience: 'both',
  aiMetadata: {
    description:
      'The best-performing posts published in a window, from stored post metrics (posts made in Social media studio and directly on the platform): views, reach, likes, comments, shares, saves and engagement, with a link; plus averages per format. Covers Facebook, Instagram, YouTube, LinkedIn (profiles and Pages), X, TikTok, Pinterest, Bluesky and Mastodon.',
    idempotent: true,
  },
  props: {
    days: Property.Number({
      displayName: 'Days',
      required: false,
      description:
        'How many days back from today (default 30, at most 93). Ignored when startDate and endDate are sent.',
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
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      description: 'How many posts (default 5)',
    }),
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: false,
      description: 'Only this account (default: every account)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_top_posts',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
