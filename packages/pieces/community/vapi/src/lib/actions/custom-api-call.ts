import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { vapiAuth, VAPI_BASE_URL } from '../auth';

const VAPI_HOST = new URL(VAPI_BASE_URL).hostname;
const VAPI_ORIGIN = `https://${VAPI_HOST}`;

const base = createCustomApiCallAction({
  baseUrl: () => VAPI_BASE_URL,
  auth: vapiAuth,
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.secret_text.trim()}`,
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${VAPI_BASE_URL}. Other hosts are called without your API key.`,
      placeholder: '/call',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  baseUrl: () => VAPI_BASE_URL,
  auth: vapiAuth,
});

export const vapiCustomApiCall = createAction({
  auth: vapiAuth,
  name: 'custom_api_call',
  classification: 'WRITE',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    let sendsKey: boolean;
    try {
      sendsKey = isVapiApi(readUrl(context.propsValue));
    } catch (error) {
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: context.propsValue.body });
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

function isVapiApi(url: string): boolean {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return true;
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error(`"${url}" is not a valid URL. Use a path such as /call, or a full URL under ${VAPI_ORIGIN}.`);
  }
  const hasLogin = target.username !== '' || target.password !== '';
  if (target.origin === VAPI_ORIGIN && !hasLogin) {
    return true;
  }
  if (target.hostname === VAPI_HOST || !['http:', 'https:'].includes(target.protocol)) {
    throw new Error(`Use a path such as /call, or a full URL under ${VAPI_ORIGIN}.`);
  }
  return false;
}
