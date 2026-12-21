import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps } from '../props';

export const trackGoalConversionAction = createAction({
  name: 'track_goal_conversion',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Track Goal Conversion',
  description: 'Record that a goal was reached in Matomo from your server',
  audience: 'both',
  aiMetadata: {
    description:
      'Records a conversion of an existing goal on a Matomo site through the Tracking API, with optional revenue. Use when the goal is reached outside the website, such as a paid licence or a signup confirmed by a webhook. Requires the ID of a goal that already exists on the site. Matomo does not confirm that it stored the conversion. Not idempotent: a retry can record the conversion again.',
    idempotent: false,
  },
  props: {
    site_id: matomoProps.site({ description: 'The site the goal belongs to.' }),
    goal: matomoProps.goal(),
    revenue: Property.Number({
      displayName: 'Revenue',
      description: 'What this conversion is worth. Leave empty to use the revenue set on the goal.',
      required: false,
    }),
    ...matomoProps.visit,
    ...matomoProps.campaign,
    ...matomoProps.page,
  },
  async run(context) {
    const auth = context.auth.props;
    const { goal, revenue } = context.propsValue;
    const tracked = await matomoApi.track({
      auth,
      siteId: matomoProps.siteOf({ auth, picked: context.propsValue.site_id }),
      params: { idgoal: String(goal), revenue },
      visit: context.propsValue,
    });
    return { ...tracked, goal_id: String(goal) };
  },
});
