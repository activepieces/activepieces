import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const getAccountAnalytics = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_account_analytics',
  classification: 'READ',
  displayName: 'Get Account Analytics',
  description: 'Returns the followers, reach and engagement of one account.',
  audience: 'both',
  aiMetadata: {
    description:
      "One account's detailed analytics from its platform: followers, reach, impressions, engagement and the platform's own metrics, day by day where the platform gives them. Works for Facebook Pages, Instagram, YouTube, LinkedIn Pages, X, TikTok, Pinterest, Bluesky, Mastodon, Google Business Profile and WhatsApp.",
    idempotent: true,
  },
  props: {
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: true,
      description: 'Social account id from "List Connected Accounts"',
    }),
    days: Property.Number({
      displayName: 'Days',
      required: false,
      description:
        'How many days back from today (default 30, at most 540). Ignored when startDate and endDate are sent.',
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
    locationId: Property.ShortText({
      displayName: 'Location ID',
      required: false,
      description:
        'Google Business Profile only: one location, an id from "List Google Business Profile Locations" (default: every location of the account)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_account_analytics',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
