import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps } from '../props';

export const trackEventAction = createAction({
  name: 'track_event',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Track Event',
  description: 'Record an event in Matomo from your server',
  audience: 'both',
  aiMetadata: {
    description:
      'Records a custom event (category, action, optional name and number value) on a Matomo site through the Tracking API, so it shows in the Events reports. Use for things that happen outside the website, such as a trial start or a licence activation. Requires the category and the action. Matomo does not confirm that it stored the event. Not idempotent: each call records a new event.',
    idempotent: false,
  },
  props: {
    category: Property.ShortText({
      displayName: 'Category',
      description: 'The group the event belongs to, such as Licence or Trial.',
      required: true,
    }),
    action: Property.ShortText({
      displayName: 'Action',
      description: 'What happened, such as Started or Purchased.',
      required: true,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'What it happened to, such as a product name.',
      required: false,
    }),
    value: Property.Number({
      displayName: 'Value',
      description: 'A number for the event, such as an amount.',
      required: false,
    }),
    site_id: matomoProps.site({ description: 'The site to record the event on.' }),
    ...matomoProps.visit,
    ...matomoProps.page,
  },
  async run(context) {
    const auth = context.auth.props;
    const { category, action, name, value } = context.propsValue;
    const tracked = await matomoApi.track({
      auth,
      siteId: matomoProps.siteOf({ auth, picked: context.propsValue.site_id }),
      params: { e_c: category, e_a: action, e_n: name, e_v: value },
      visit: context.propsValue,
    });
    return { ...tracked, category, action };
  },
});
