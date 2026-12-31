import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { CLEAROUT_BASE_URL } from '../api';
import { clearoutAuth } from '../auth';

const CLEAROUT_DOMAIN = 'clearout.io';

const base = createCustomApiCallAction({
  baseUrl: () => CLEAROUT_BASE_URL,
  auth: clearoutAuth,
  authMapping: async (auth) => ({
    Authorization: auth.props.apiKey,
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${CLEAROUT_BASE_URL}. Other hosts are called without your API token.`,
      placeholder: '/email_verify/getcredits',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  baseUrl: () => CLEAROUT_BASE_URL,
  auth: clearoutAuth,
});

export const clearoutCustomApiCall = createAction({
  auth: clearoutAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends any request to the Clearout API at https://api.clearout.io/v2 with the connection API token, for endpoints the other actions do not cover. A full URL outside clearout.io is called without the token. Can change data or use credits depending on the endpoint.',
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
    if (target === 'clearout') {
      return base.run(context);
    }
    const error = new Error(
      `Use a path such as /email_verify/getcredits, or a full URL that starts with https:// and is on ${CLEAROUT_DOMAIN}. Nothing was sent.`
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
    return 'clearout';
  }
  if (!URL.canParse(url)) {
    return 'refused';
  }
  const { protocol, hostname, port, username, password } = new URL(url);
  if (hostname === CLEAROUT_DOMAIN || hostname.endsWith(`.${CLEAROUT_DOMAIN}`)) {
    const isPlainHttps = protocol === 'https:' && port === '' && username === '' && password === '';
    return isPlainHttps ? 'clearout' : 'refused';
  }
  return protocol === 'https:' || protocol === 'http:' ? 'other' : 'refused';
}

type RequestTarget = 'clearout' | 'other' | 'refused';
