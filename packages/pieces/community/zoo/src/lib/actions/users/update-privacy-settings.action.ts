import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const updatePrivacySettingsAction = createAction({
  name: 'update_privacy_settings',
  classification: 'WRITE',
  displayName: 'Update Privacy Settings',
  description: 'Update your user privacy settings',
  audience: 'both',
  aiMetadata: { description: 'Update the privacy settings of the authenticated Zoo user with a settings object; the only setting is can_train_on_data (boolean). Applying the same settings repeatedly yields the same state (idempotent). Read current values first with the get privacy settings action.', idempotent: true },
  auth: zooAuth,
  // category: 'Users',
  props: {
    settings: Property.Object({
      displayName: 'Privacy Settings',
      required: true,
      description: 'Add can_train_on_data with the value true or false.',
    }),
  },
  async run({ auth, propsValue }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.PUT,
      url: 'https://api.zoo.dev/user/privacy',
      headers: {
        Authorization: `Bearer ${auth.secret_text}`,
      },
      body: toPrivacyBody(propsValue.settings),
    });
    return response.body;
  },
});

function toPrivacyBody(settings: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(settings).map(([key, value]) => [key, toBooleanIfText(value)]));
}

function toBooleanIfText(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  return normalized === 'false' ? false : value;
}
