import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { clockodoAuth } from '../auth';
import { clockodoHeaders } from '../common/client';
import { clockodoOutputSchemas } from '../common/output-schemas';

const BASE_URL = 'https://my.clockodo.com/api';

const base = createCustomApiCallAction({
  baseUrl: () => BASE_URL,
  auth: clockodoAuth,
  authMapping: async (auth) => ({
    'X-ClockodoApiUser': (auth?.props?.email ?? '').trim(),
    'X-ClockodoApiKey': (auth?.props?.token ?? '').trim(),
    'X-Clockodo-External-Application': clockodoHeaders.identification({
      name: auth?.props?.company_name ?? '',
      email: auth?.props?.company_email ?? '',
    }),
    'Accept-Language': 'en',
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${BASE_URL}`,
      placeholder: '/v3/customers',
    },
    followRedirects: {
      description: 'Not used: Clockodo requests never follow redirects.',
    },
  },
});

export default createAction({
  auth: clockodoAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  props: base.props,
  propertyGroups: base.propertyGroups,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends any request to the Clockodo API at https://my.clockodo.com/api with the connection API key, for endpoints the other actions do not cover. Returns the status and body. Can change data depending on the method.',
    idempotent: false,
  },
  outputSchema: clockodoOutputSchemas.customApiCall,
  async run(context) {
    assertClockodoUrl({ value: context.propsValue.url });
    return base.run({ ...context, propsValue: { ...context.propsValue, followRedirects: false } });
  },
});

function assertClockodoUrl({ value }: { value: unknown }): void {
  const raw: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'url') : undefined;
  if (typeof raw !== 'string') {
    return;
  }
  const text = raw.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text) && !text.startsWith('//')) {
    return;
  }
  const { protocol, hostname, username, password } = new URL(text, BASE_URL);
  const onClockodo = hostname === 'clockodo.com' || hostname.endsWith('.clockodo.com');
  if (protocol !== 'https:' || !onClockodo || username || password) {
    throw new Error('The URL must start with https:// and be on clockodo.com, so your API key is not sent anywhere else.');
  }
}
