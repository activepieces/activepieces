import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { invoiceninjaAuth } from '../common/auth';
import { invoiceNinjaClient } from '../common/client';

const base = createCustomApiCallAction({
  auth: invoiceninjaAuth,
  baseUrl: (auth) => (auth ? invoiceNinjaClient.apiBaseUrl(auth.props.base_url) : ''),
  authMapping: async (auth) => invoiceNinjaClient.authHeaders(auth.props),
  props: {
    url: {
      description: 'Full URL, or a path relative to your Base URL plus /api/v1. Any other address is called without your API token.',
      placeholder: '/invoices',
    },
    followRedirects: {
      description: 'Follow 3xx redirects instead of returning them as the response. Your API token is sent to the new address too, even on another host.',
    },
  },
});

const baseWithoutToken = createCustomApiCallAction({
  auth: invoiceninjaAuth,
  baseUrl: (auth) => (auth ? invoiceNinjaClient.apiBaseUrl(auth.props.base_url) : ''),
});

export const invoiceNinjaCustomApiCall = createAction({
  auth: invoiceninjaAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const url = readUrl(context.propsValue.url);
    const route = routeOf({ url, baseUrl: invoiceNinjaClient.apiBaseUrl(context.auth.props.base_url) });
    if (route.kind === 'refused') {
      const error = new Error(route.reason);
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    const request = { ...context, propsValue: { ...context.propsValue, url: { url } } };
    return route.kind === 'withToken' ? base.run(request) : baseWithoutToken.run(request);
  },
});

function readUrl(value: unknown): string {
  const url = invoiceNinjaClient.isRecord(value) && typeof value['url'] === 'string' ? value['url'].trim() : '';
  return url.replace(/^https?:\/\//i, (scheme) => scheme.toLowerCase());
}

function routeOf({ url, baseUrl }: { url: string; baseUrl: string }): Route {
  const isFullUrl = /^https?:\/\//.test(url);
  if (!isFullUrl && (url.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(url))) {
    return refused(`"${url}" is not a valid URL. Use a path such as /invoices, or a full URL that starts with https://.`);
  }
  const target = parseUrl(isFullUrl ? url : `${baseUrl}/${url.replace(/^\//, '')}`);
  if (!target) {
    return refused(`"${url}" is not a valid URL. Use a path such as /invoices, or a full URL that starts with https://.`);
  }
  const own = new URL(baseUrl);
  const isOwnApi = target.hostname === own.hostname && (target.pathname === own.pathname || target.pathname.startsWith(`${own.pathname}/`));
  if (!isOwnApi) {
    return isFullUrl ? { kind: 'withoutToken' } : refused(`The path must stay under ${baseUrl}.`);
  }
  if (hasRelativeSegment(url)) {
    return refused('The URL must not contain ".." segments.');
  }
  if (target.username !== '' || target.password !== '') {
    return refused('The URL must not contain a username or password.');
  }
  if (target.protocol !== 'https:' && target.origin !== own.origin) {
    return refused(`Your API token is only sent over https. Use a path such as /invoices, or a full URL under ${baseUrl}.`);
  }
  return { kind: 'withToken' };
}

function parseUrl(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

function hasRelativeSegment(url: string): boolean {
  return url
    .split(/[?#]/)[0]
    .split('/')
    .some((part) => part === '..' || part.toLowerCase().includes('%2e'));
}

function refused(reason: string): Route {
  return { kind: 'refused', reason };
}

type Route = { kind: 'withToken' } | { kind: 'withoutToken' } | { kind: 'refused'; reason: string };
