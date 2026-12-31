import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { lemonSqueezyAuth } from '../common/auth';
import { LEMON_SQUEEZY_API_BASE, getLemonSqueezyHeaders } from '../common/client';

const LEMON_SQUEEZY_HOST = 'api.lemonsqueezy.com';
const LEMON_SQUEEZY_ORIGIN = `https://${LEMON_SQUEEZY_HOST}`;

const base = createCustomApiCallAction({
  auth: lemonSqueezyAuth,
  baseUrl: () => LEMON_SQUEEZY_API_BASE,
  authMapping: async (auth) => getLemonSqueezyHeaders(auth.secret_text),
  props: {
    url: {
      description: `Full URL, or a path relative to ${LEMON_SQUEEZY_API_BASE}. Other hosts are called without your API key.`,
      placeholder: '/stores',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: lemonSqueezyAuth,
  baseUrl: () => LEMON_SQUEEZY_API_BASE,
  authMapping: async () => ({
    Accept: 'application/vnd.api+json',
    'Content-Type': 'application/vnd.api+json',
  }),
});

export const lemonSqueezyCustomApiCall = createAction({
  auth: lemonSqueezyAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const { body, body_type: bodyType, failsafe } = context.propsValue;
    let sendsKey: boolean;
    try {
      sendsKey = isLemonSqueezyApi(readUrl(context.propsValue));
    } catch (error) {
      if (failsafe) {
        return toFailsafeOutput({ error, requestBody: bodyType ? body?.['data'] : body });
      }
      throw error;
    }
    return sendsKey ? base.run(context) : baseWithoutKey.run(context);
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

function isLemonSqueezyApi(url: string): boolean {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return true;
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error(`"${url}" is not a valid URL. Use a path such as /stores, or a full URL under ${LEMON_SQUEEZY_ORIGIN}.`);
  }
  const hasLogin = target.username !== '' || target.password !== '';
  if (target.origin === LEMON_SQUEEZY_ORIGIN && !hasLogin) {
    return true;
  }
  if (target.hostname === LEMON_SQUEEZY_HOST || !['http:', 'https:'].includes(target.protocol)) {
    throw new Error(`Use a path such as /stores, or a full URL under ${LEMON_SQUEEZY_ORIGIN}.`);
  }
  return false;
}
