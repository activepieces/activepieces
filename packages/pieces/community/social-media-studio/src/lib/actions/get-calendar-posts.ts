import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getCalendarPosts = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_calendar_posts',
  classification: 'SEARCH',
  displayName: 'Search Posts by Date',
  description: 'Returns the posts scheduled or published between two dates.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get posts for a date range (calendar view). Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    startDate: Property.ShortText({
      displayName: 'Start Date',
      required: true,
      description: 'Start date (ISO 8601)',
    }),
    endDate: Property.ShortText({
      displayName: 'End Date',
      required: true,
      description: 'End date (ISO 8601)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_calendar_posts',
      values: context.propsValue,
      nullable: [],
      list: 'posts',
    });
  },
});
