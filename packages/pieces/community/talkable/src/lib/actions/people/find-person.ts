import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const findPerson = createAction({
  name: 'find_person',
  classification: 'READ',
  auth: talkableAuth,
  displayName: 'Find person',
  description: 'Find person by email',
  audience: 'both',
  aiMetadata: { description: 'Look up a Talkable person record by email and return the requested slice of their data; the scope selector switches between general profile info, referrals as advocate, referrals as friend, rewards, shares, or personal data. Use to fetch a known customer\'s referral/loyalty details. Read-only; the email and chosen scope are required.', idempotent: true },
  props: {
    email: Property.ShortText({
      displayName: 'Person email',
      description: undefined,
      required: true,
    }),
    scope: Property.StaticDropdown({
      displayName: 'Scope',
      description: 'Select scope',
      required: true,
      options: {
        options: [
          {
            label: 'General information',
            value: '/',
          },
          {
            label: 'Referrals as advocate',
            value: '/referrals_as_advocate',
          },
          {
            label: 'Referrals as friend',
            value: '/referrals_as_friend',
          },
          {
            label: 'Rewards',
            value: '/rewards',
          },
          {
            label: 'Shares',
            value: '/shares_by',
          },
          {
            label: 'Personal data',
            value: '/personal_data',
          },
        ],
      },
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    const { email, scope } = context.propsValue;
    const scopePath = SCOPE_PATHS.get(scope);
    if (!scopePath) {
      throw new Error('Scope must be one of the listed options. For another Talkable endpoint, use Custom API Call.');
    }
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.GET,
      path: ['people', email, ...scopePath],
      query: { site_slug: site },
    });
  },
});

const SCOPE_PATHS = new Map<string, string[]>([
  ['', []],
  ['/', []],
  ['/referrals_as_advocate', ['referrals_as_advocate']],
  ['/referrals_as_friend', ['referrals_as_friend']],
  ['/rewards', ['rewards']],
  ['/shares_by', ['shares_by']],
  ['/personal_data', ['personal_data']],
]);
