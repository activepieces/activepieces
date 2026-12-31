import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { clockodoAuth } from '../auth';
import { clockodoHeaders } from '../common/client';

const BASE_URL = 'https://my.clockodo.com/api';
const CLOCKODO_DOMAIN = 'clockodo.com';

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
      description: `Full URL, or a path relative to ${BASE_URL}. Other hosts are called without your API key.`,
      placeholder: '/v3/customers',
    },
    followRedirects: {
      description: 'Only for other hosts: calls to Clockodo carry your API key and never follow redirects.',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  baseUrl: () => BASE_URL,
  auth: clockodoAuth,
});

export default createAction({
  auth: clockodoAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends any request to the Clockodo API at https://my.clockodo.com/api with the connection API key, for endpoints the other actions do not cover. A full URL on another host is called without the key. Can change data depending on the method.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const target = resolveTarget(readUrl(context.propsValue));
    if (target === 'other') {
      return baseWithoutKey.run(context);
    }
    if (target === 'clockodo') {
      return base.run({ ...context, propsValue: { ...context.propsValue, followRedirects: false } });
    }
    const error = new Error(
      `Use a path such as /v3/customers, or a full URL that starts with https:// and is on ${CLOCKODO_DOMAIN}. Nothing was sent.`
    );
    if (context.propsValue.failsafe) {
      return toFailsafeOutput({ error, requestBody: undefined });
    }
    throw error;
  },
});

function readUrl(propsValue: unknown): string {
  if (typeof propsValue !== 'object' || propsValue === null || !('url' in propsValue)) {
    return '';
  }
  const field = propsValue.url;
  if (typeof field !== 'object' || field === null || !('url' in field)) {
    return '';
  }
  return typeof field.url === 'string' ? field.url.trim() : '';
}

function resolveTarget(url: string): RequestTarget {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return 'clockodo';
  }
  if (!URL.canParse(url)) {
    return 'refused';
  }
  const { protocol, hostname, port, username, password } = new URL(url);
  if (hostname === CLOCKODO_DOMAIN || hostname.endsWith(`.${CLOCKODO_DOMAIN}`)) {
    const isPlainHttps = protocol === 'https:' && port === '' && username === '' && password === '';
    return isPlainHttps ? 'clockodo' : 'refused';
  }
  return protocol === 'https:' || protocol === 'http:' ? 'other' : 'refused';
}

type RequestTarget = 'clockodo' | 'other' | 'refused';
