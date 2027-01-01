import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { fliqrAuth } from '../auth';
import { fliqrConfig } from '../common/models';

const FLIQR_HOST = 'app.fliqr.ai';
const FLIQR_ORIGIN = `https://${FLIQR_HOST}`;
const USE_FLIQR_URL = `Use a path such as /accounts/flows, or a full URL under ${FLIQR_ORIGIN}.`;

const base = createCustomApiCallAction({
  auth: fliqrAuth,
  baseUrl: () => fliqrConfig.baseUrl,
  authMapping: async (auth) => ({
    [fliqrConfig.accessTokenHeaderKey]: auth.secret_text,
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${fliqrConfig.baseUrl}. Other hosts are called without your token.`,
      placeholder: '/accounts/flows',
    },
    followRedirects: {
      description: 'Only for other hosts: calls to Fliqr carry your token and never follow redirects.',
    },
  },
});

const baseWithoutToken = createCustomApiCallAction({
  auth: fliqrAuth,
  baseUrl: () => fliqrConfig.baseUrl,
});

export const fliqrCustomApiCall = createAction({
  auth: fliqrAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send a raw authenticated request to the Fliqr AI API for endpoints no other step covers. The access token is sent only to https://app.fliqr.ai; a full URL on another host is called without it. Whether a retry is safe depends on the method and endpoint.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const rawUrl = readUrl(context.propsValue);
    const url = rawUrl === undefined ? undefined : normaliseUrl(rawUrl);
    let sendsToken: boolean;
    try {
      sendsToken = isFliqrApi(url ?? '');
    } catch (error) {
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    const propsValue = url === undefined ? context.propsValue : { ...context.propsValue, url: { url } };
    return sendsToken
      ? base.run({ ...context, propsValue: { ...propsValue, followRedirects: false } })
      : baseWithoutToken.run({ ...context, propsValue });
  },
});

function readUrl(propsValue: unknown): string | undefined {
  if (typeof propsValue !== 'object' || propsValue === null || !('url' in propsValue)) {
    return undefined;
  }
  const field = propsValue.url;
  if (typeof field !== 'object' || field === null || !('url' in field)) {
    return undefined;
  }
  return typeof field.url === 'string' ? field.url : undefined;
}

function normaliseUrl(url: string): string {
  return url.trim().replace(/^[a-z][a-z0-9+.-]*:/i, (scheme) => scheme.toLowerCase());
}

function isFliqrApi(url: string): boolean {
  if (!/^[a-z][a-z0-9+.-]*:/.test(url) && !url.startsWith('//')) {
    return true;
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error(url.includes('@') ? USE_FLIQR_URL : `"${url}" is not a valid URL. ${USE_FLIQR_URL}`);
  }
  const hasLogin = target.username !== '' || target.password !== '';
  if (target.origin === FLIQR_ORIGIN && !hasLogin) {
    return true;
  }
  if (target.hostname === FLIQR_HOST || !['http:', 'https:'].includes(target.protocol)) {
    throw new Error(USE_FLIQR_URL);
  }
  return false;
}
