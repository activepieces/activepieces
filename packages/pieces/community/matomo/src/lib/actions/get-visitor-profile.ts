import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps } from '../props';

export const getVisitorProfileAction = createAction({
  name: 'get_visitor_profile',
  classification: 'READ',
  auth: matomoAuth,
  displayName: 'Get Visitor Profile',
  description: 'Look up what Matomo knows about one person: their visits, pages and revenue',
  audience: 'both',
  aiMetadata: {
    description:
      'Reads the Matomo profile of one visitor of a site: number of visits and actions, first and last visit, total ecommerce revenue and the most recent visits. Look the person up by User ID (the value sent as user ID when tracking, often an email address) or by the 16 character Matomo Visitor ID; one of the two is required and the Visitor ID wins. Returns found: false when Matomo has no visits for them. The visitor profile must be enabled in Matomo. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    site_id: matomoProps.site({ description: 'The site to look the person up on.' }),
    user_id: Property.ShortText({
      displayName: 'User ID',
      description: 'The User ID the person was tracked with, such as an email address.',
      required: false,
    }),
    visitor_id: Property.ShortText({
      displayName: 'Visitor ID',
      description: 'The Matomo visitor ID (16 characters). Use it when the person has no User ID.',
      required: false,
    }),
    visits: Property.Number({
      displayName: 'Recent Visits',
      description: 'How many of the most recent visits to list. Matomo lists 10 when empty.',
      required: false,
    }),
  },
  async run(context) {
    const auth = context.auth.props;
    return matomoApi.getVisitorProfile({
      auth,
      siteId: matomoProps.siteOf({ auth, picked: context.propsValue.site_id }),
      userId: context.propsValue.user_id,
      visitorId: context.propsValue.visitor_id,
      visits: context.propsValue.visits,
    });
  },
});
