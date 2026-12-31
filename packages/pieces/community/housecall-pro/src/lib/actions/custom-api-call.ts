import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { baseUrl, housecallProAuth } from '../common';

const HOUSECALL_PRO_HOST = 'api.housecallpro.com';
const HOUSECALL_PRO_ORIGIN = `https://${HOUSECALL_PRO_HOST}`;

const base = createCustomApiCallAction({
  auth: housecallProAuth,
  baseUrl: () => baseUrl,
  authMapping: async (auth, propsValue) => ({
    Authorization: `Token ${auth.secret_text}`,
    ...contentTypeFor({ bodyType: propsValue['body_type'] }),
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${HOUSECALL_PRO_ORIGIN}. Other hosts are called without your API key.`,
      placeholder: '/customers',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: housecallProAuth,
  baseUrl: () => baseUrl,
  authMapping: async (_auth, propsValue) => contentTypeFor({ bodyType: propsValue['body_type'] }),
});

export const housecallProCustomApiCall = createAction({
  auth: housecallProAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    let sendsKey: boolean;
    try {
      sendsKey = isHousecallProApi(readUrl(context.propsValue));
    } catch (error) {
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    return sendsKey ? base.run(context) : baseWithoutKey.run(context);
  },
});

function contentTypeFor({ bodyType }: { bodyType: unknown }): Record<string, string> {
  return bodyType === 'form_data' ? {} : { 'Content-Type': 'application/json' };
}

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

function isHousecallProApi(url: string): boolean {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return true;
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error(`"${url}" is not a valid URL. Use a path such as /customers, or a full URL under ${HOUSECALL_PRO_ORIGIN}.`);
  }
  const hasLogin = target.username !== '' || target.password !== '';
  if (target.origin === HOUSECALL_PRO_ORIGIN && !hasLogin) {
    return true;
  }
  if (target.hostname === HOUSECALL_PRO_HOST || !['http:', 'https:'].includes(target.protocol)) {
    throw new Error(`Use a path such as /customers, or a full URL under ${HOUSECALL_PRO_ORIGIN}.`);
  }
  return false;
}
