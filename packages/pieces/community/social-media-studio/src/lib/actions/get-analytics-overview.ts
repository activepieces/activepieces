import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const getAnalyticsOverview = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_analytics_overview',
  classification: 'READ',
  displayName: 'Get Analytics Overview',
  description:
    'Returns totals for followers, reach and engagement across accounts over a period.',
  audience: 'both',
  aiMetadata: {
    description:
      'Performance across every connected account for a window, next to the window before: reach, views, engagement and follower gain in total, per platform and per account; how many posts were published; the top posts and which format (reel, video, carousel, image, text, story) does best; and the best hours to post.',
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
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: false,
      description: 'Only this account (default: every account)',
    }),
    includeDaily: Property.Checkbox({
      displayName: 'Include Daily',
      required: false,
      description: 'Add the day-by-day series (default false)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_analytics_overview',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
