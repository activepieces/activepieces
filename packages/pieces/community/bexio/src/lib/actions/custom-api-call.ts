import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { bexioCommon } from '../common';

const TOKEN_ORIGINS = [bexioCommon.baseUrl, 'https://auth.bexio.com'];

const base = createCustomApiCallAction({
  auth: bexioAuth,
  baseUrl: () => bexioCommon.baseUrl,
  props: {
    url: {
      description: `Full URL, or a path relative to ${bexioCommon.baseUrl}. Hosts outside Bexio are called without your access token.`,
      placeholder: '/2.0/contact',
    },
  },
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.access_token}`,
  }),
});

const baseWithoutToken = createCustomApiCallAction({
  auth: bexioAuth,
  baseUrl: () => bexioCommon.baseUrl,
});

export const bexioCustomApiCall = createAction({
  auth: bexioAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const target = targetOf(readUrl(context.propsValue));
    if (target === 'refused') {
      const error = new Error(`Use a path such as /2.0/contact, or a full URL under ${bexioCommon.baseUrl}.`);
      if (context.propsValue['failsafe']) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    return target === 'bexio' ? base.run(context) : baseWithoutToken.run(context);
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
  return typeof field.url === 'string' ? field.url : '';
}

function targetOf(url: string): 'bexio' | 'other' | 'refused' {
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return 'bexio';
  }
  const target = parseUrl(url);
  if (target === undefined) {
    return 'refused';
  }
  if (!TOKEN_ORIGINS.some((origin) => new URL(origin).hostname === target.hostname)) {
    return 'other';
  }
  const hasLogin = target.username !== '' || target.password !== '';
  return TOKEN_ORIGINS.includes(target.origin) && !hasLogin ? 'bexio' : 'refused';
}

function parseUrl(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}
