import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';

const base = createCustomApiCallAction({
  auth: matomoAuth,
  baseUrl: (auth) => (auth ? matomoApi.normaliseDomain(auth.props.domain) : ''),
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.props.tokenAuth}`,
  }),
  props: {
    url: {
      description: 'Full URL, or a path relative to your Matomo address. Other hosts are called without your auth token.',
      placeholder: '/index.php?module=API&method=API.getMatomoVersion&format=JSON',
    },
  },
});

const baseWithoutToken = createCustomApiCallAction({
  auth: matomoAuth,
  baseUrl: (auth) => (auth ? matomoApi.normaliseDomain(auth.props.domain) : ''),
});

export const matomoCustomApiCall = createAction({
  auth: matomoAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const sendsToken = isMatomoServer({
      url: readUrl(context.propsValue),
      baseUrl: matomoApi.normaliseDomain(context.auth.props.domain),
    });
    return sendsToken ? base.run(context) : baseWithoutToken.run(context);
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

function isMatomoServer({ url, baseUrl }: { url: string; baseUrl: string }): boolean {
  if (!/^https?:\/\//i.test(url)) {
    return true;
  }
  return hostnameOf(url) === hostnameOf(baseUrl);
}

function hostnameOf(url: string): string | undefined {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}
