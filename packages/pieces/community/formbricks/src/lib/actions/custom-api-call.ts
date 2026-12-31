import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty, createAction } from '@activepieces/pieces-framework';
import { formBricksAuth } from '../common/auth';
import { normalizeAppUrl } from '../common/client';

const baseUrl = (auth?: AppConnectionValueForAuthProperty<typeof formBricksAuth>) => (auth ? `${normalizeAppUrl(auth.props.appUrl)}/api/v1` : '');

const base = createCustomApiCallAction({
  auth: formBricksAuth,
  baseUrl,
  authMapping: async (auth) => ({
    'x-api-key': auth.props.apiKey.trim(),
  }),
  props: {
    url: {
      description: 'Full URL, or a path after /api/v1 on your Formbricks App URL. Other hosts are called without your API key.',
      placeholder: '/management/surveys',
    },
    followRedirects: {
      description: 'Follow 3xx redirects instead of returning them as the response. Your API key is sent to the new address too.',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: formBricksAuth,
  baseUrl,
});

export const formbricksCustomApiCall = createAction({
  auth: formBricksAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const { url, sendsKey } = resolveTarget({ url: readUrl(context.propsValue), appUrl: context.auth.props.appUrl });
    const resolved = { ...context, propsValue: { ...context.propsValue, url: { url } } };
    return sendsKey ? base.run(resolved) : baseWithoutKey.run(resolved);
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

function resolveTarget({ url, appUrl }: { url: string; appUrl: string }): { url: string; sendsKey: boolean } {
  if (!/^https?:\/\//i.test(url)) {
    return { url, sendsKey: true };
  }
  const own = new URL(normalizeAppUrl(appUrl));
  const target = parseUrl(url);
  if (target?.hostname !== own.hostname) {
    return { url, sendsKey: false };
  }
  if (own.protocol === 'https:') {
    target.protocol = 'https:';
  }
  return { url: target.toString(), sendsKey: true };
}

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}
