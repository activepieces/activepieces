import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const updateUserAction = createAction({
  name: 'update_user',
  classification: 'WRITE',
  displayName: 'Update User',
  description: 'Update your user information',
  audience: 'both',
  aiMetadata: { description: 'Update the authenticated Zoo user\'s first and last name from a full name: the first word becomes the first name and the rest the last name; a one-word name changes only the first name. Fails when no name is given. It cannot change the email. Applying the same name again yields the same state (idempotent). Affects the current account only, not arbitrary users.', idempotent: true },
  auth: zooAuth,
  // category: 'Users',
  propertyGroups: [
    { key: 'profile', display: 'section', label: 'Profile', icon: 'user', props: ['name'] },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'Jane Doe',
      required: false,
      description: 'Your full name. A single word changes only your first name.',
    }),
    email: Property.ShortText({
      displayName: 'Email',
      advanced: true,
      required: false,
      description: 'Zoo ignores this value. Change your email in your Zoo account.',
    }),
  },
  async run({ auth, propsValue }) {
    const nameFields = toNameFields(propsValue.name);
    if (!nameFields) {
      throw new Error('Nothing to update: enter a Name. Zoo does not change the email through this step.');
    }
    const response = await httpClient.sendRequest({
      method: HttpMethod.PUT,
      url: 'https://api.zoo.dev/user',
      headers: {
        Authorization: `Bearer ${auth.secret_text}`,
      },
      body: { ...nameFields, image: '' },
    });
    return response.body;
  },
});

function toNameFields(fullName: string | undefined): Record<string, string> | null {
  const [firstName, ...rest] = (fullName ?? '').trim().split(/\s+/);
  if (!firstName) {
    return null;
  }
  return { first_name: firstName, ...(rest.length > 0 ? { last_name: rest.join(' ') } : {}) };
}
