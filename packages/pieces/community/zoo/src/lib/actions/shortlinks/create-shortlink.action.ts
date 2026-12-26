import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const createShortlinkAction = createAction({
  name: 'create_shortlink',
  classification: 'WRITE',
  displayName: 'Create Shortlink',
  description: 'Create a new shortlink for your user account',
  audience: 'both',
  aiMetadata: { description: 'Create a new Zoo shortlink for the authenticated user that redirects to a target URL. Zoo generates the key and returns it. Not idempotent: repeated calls create distinct shortlinks.', idempotent: false },
  auth: zooAuth,
  // category: 'Shortlinks',
  propertyGroups: [
    { key: 'shortlink', display: 'section', label: 'Shortlink', icon: 'send', props: ['url'] },
  ],
  props: {
    url: Property.ShortText({
      displayName: 'URL',
      placeholder: 'https://example.com/page',
      required: true,
      description: 'The URL to shorten',
    }),
    key: Property.ShortText({
      displayName: 'Key',
      advanced: true,
      required: false,
      description: 'Zoo creates its own key and ignores this value.',
    }),
  },
  async run({ auth, propsValue }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: 'https://api.zoo.dev/user/shortlinks',
      headers: {
        Authorization: `Bearer ${auth.secret_text}`,
      },
      body: {
        url: propsValue.url,
        ...(propsValue.key && { key: propsValue.key }),
      },
    });
    return response.body;
  },
});
