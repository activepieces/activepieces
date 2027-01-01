import {
  createCustomApiCallAction,
  toFailsafeOutput,
} from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { bannerbearAuth } from '../auth';
import { bannerbearClient } from '../common/client';

const ROOT_HOST = 'bannerbear.com';

const getBaseUrl = (auth?: { secret_text: string }) =>
  auth
    ? bannerbearClient.getBaseUrl(auth.secret_text)
    : 'https://api.bannerbear.com/v2';

const base = createCustomApiCallAction({
  auth: bannerbearAuth,
  baseUrl: getBaseUrl,
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.secret_text.trim()}`,
  }),
  props: {
    url: {
      description:
        'Full URL or a path under https://api.bannerbear.com/v2 (V5 key: /v5). Other hosts are called without your API key.',
      placeholder: '/images',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: bannerbearAuth,
  baseUrl: getBaseUrl,
});

export const bannerbearCustomApiCall = createAction({
  auth: bannerbearAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send any request to the Bannerbear API with this connection. Relative paths resolve to https://api.bannerbear.com/v2, or /v5 when the connection uses a V5 key. The API key is sent only over https to bannerbear.com and its subdomains, such as https://sync.api.bannerbear.com; a full URL on another host is called without it. Returns the HTTP status, headers and body. Whether a retry is safe depends on the method and endpoint.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const target = classifyUrl(readUrl(context.propsValue));
    if (target === 'refused') {
      const error = new Error(
        'Use a path such as /images, or a full https URL. A bannerbear.com URL must have no port, username or password, so your API key stays safe.'
      );
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    return target === 'bannerbear'
      ? base.run(context)
      : baseWithoutKey.run(context);
  },
});

function readUrl(propsValue: unknown): string {
  if (
    typeof propsValue !== 'object' ||
    propsValue === null ||
    !('url' in propsValue)
  ) {
    return '';
  }
  const field = propsValue.url;
  if (typeof field !== 'object' || field === null || !('url' in field)) {
    return '';
  }
  return typeof field.url === 'string' ? field.url.trim() : '';
}

function classifyUrl(url: string): UrlTarget {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return 'bannerbear';
  }
  const target = parseUrl(url);
  if (!target || !['http:', 'https:'].includes(target.protocol)) {
    return 'refused';
  }
  const isBannerbear =
    target.hostname === ROOT_HOST || target.hostname.endsWith(`.${ROOT_HOST}`);
  if (!isBannerbear) {
    return 'other';
  }
  const isSafe =
    target.protocol === 'https:' &&
    target.port === '' &&
    target.username === '' &&
    target.password === '';
  return isSafe ? 'bannerbear' : 'refused';
}

function parseUrl(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

type UrlTarget = 'bannerbear' | 'other' | 'refused';
