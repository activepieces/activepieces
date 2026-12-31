import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { getAccessToken, SENDPULSE_BASE_URL } from '../common/client';

const base = createCustomApiCallAction({
  auth: sendpulseAuth,
  baseUrl: () => SENDPULSE_BASE_URL,
  authMapping: async (auth) => {
    const token = await getAccessToken({ auth: auth.props, useCache: false });
    return {
      Authorization: `Bearer ${token}`,
    };
  },
  props: {
    url: {
      description: `Full URL, or a path relative to ${SENDPULSE_BASE_URL}`,
      placeholder: '/addressbooks',
    },
  },
});

export const sendpulseCustomApiCall = createAction({
  auth: sendpulseAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: 'Send any request to the SendPulse API. Your access token is added for you.',
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    assertSendPulseUrl({ value: context.propsValue.url });
    return base.run(context);
  },
});

function assertSendPulseUrl({ value }: { value: unknown }): void {
  const raw: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'url') : undefined;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!/^https?:\/\//i.test(text)) {
    return;
  }
  const { origin, username, password } = new URL(text);
  if (origin !== SENDPULSE_BASE_URL || username || password) {
    throw new Error(`The URL must be on ${SENDPULSE_BASE_URL}, so your SendPulse token is not sent anywhere else.`);
  }
}
