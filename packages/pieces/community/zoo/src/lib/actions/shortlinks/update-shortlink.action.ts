import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const updateShortlinkAction = createAction({
  name: 'update_shortlink',
  classification: 'WRITE',
  displayName: 'Update Shortlink',
  description: 'Update an existing shortlink',
  audience: 'both',
  aiMetadata: { description: 'Currently unavailable: Zoo\'s API cannot change where a shortlink points, so calls fail. Delete the shortlink and create a new one instead.', idempotent: true },
  auth: zooAuth,
  // category: 'Shortlinks',
  propertyGroups: [
    { key: 'shortlink', display: 'section', label: 'Shortlink', icon: 'send', props: ['notice', 'key', 'url'] },
  ],
  props: {
    notice: Property.MarkDown({
      value: 'Zoo cannot change where a shortlink points, so this step fails. Delete it and create a new one.',
      variant: MarkdownVariant.WARNING,
    }),
    key: Property.ShortText({
      displayName: 'Key',
      required: true,
      description: 'The last part of the short URL, from List User Shortlinks.',
    }),
    url: Property.ShortText({
      displayName: 'URL',
      required: true,
      description: 'The new URL for the shortlink',
    }),
  },
  async run({ auth, propsValue }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.PUT,
      url: `https://api.zoo.dev/user/shortlinks/${propsValue.key}`,
      headers: {
        Authorization: `Bearer ${auth.secret_text}`,
      },
      body: {
        url: propsValue.url,
      },
    });
    return response.body;
  },
});
