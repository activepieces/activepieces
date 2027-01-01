import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { iloveapiAuth } from '../common/auth';
import { iLoveApi } from '../common/client';
import { iloveHost } from '../common/host';

const CUSTOM_API_BASE = 'https://api.ilovepdf.com/v1';

const base = createCustomApiCallAction({
  auth: iloveapiAuth,
  baseUrl: () => CUSTOM_API_BASE,
  authMapping: async (auth) => ({
    Authorization: `Bearer ${await iLoveApi.authenticate({ publicKey: auth.secret_text })}`,
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${CUSTOM_API_BASE}. Hosts outside iLoveAPI are called without your access token.`,
      placeholder: '/signature/list',
    },
  },
});

const baseWithoutToken = createCustomApiCallAction({
  auth: iloveapiAuth,
  baseUrl: () => CUSTOM_API_BASE,
});

export const customApiCallAction = createAction({
  auth: iloveapiAuth,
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
      const error = new Error(`Use a path such as /signature/list, or a full URL under ${CUSTOM_API_BASE}.`);
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    return target === 'iloveapi' ? base.run(context) : baseWithoutToken.run(context);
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

function targetOf(url: string): 'iloveapi' | 'other' | 'refused' {
  if (url === '') {
    return 'refused';
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return 'iloveapi';
  }
  if (iloveHost.isAllowedUrl(url)) {
    return 'iloveapi';
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return 'refused';
  }
  const isWeb = target.protocol === 'http:' || target.protocol === 'https:';
  return isWeb && !iloveHost.isIloveHostname(target.hostname) ? 'other' : 'refused';
}
