import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { tryCatchSync } from '@activepieces/core-utils';
import { netsuiteAuth } from '../auth';
import { netsuiteHosts } from '../common/client';
import { createOAuthHeader } from '../common/oauth';

const base = createCustomApiCallAction({
  auth: netsuiteAuth,
  baseUrl: (auth) => (auth ? suiteTalkUrl({ accountId: auth.props.accountId }) : ''),
  authMapping: async (auth, propsValue) => ({
    Authorization: createOAuthHeader(
      auth.props.accountId,
      auth.props.consumerKey,
      auth.props.consumerSecret,
      auth.props.tokenId,
      auth.props.tokenSecret,
      propsValue['url']['url'],
      propsValue['method'],
      propsValue['queryParams']
    ),
    prefer: 'transient',
    Cookie: 'NS_ROUTING_VERSION=LAGGING',
  }),
  props: {
    url: {
      description:
        "Full URL, or a path relative to your account's SuiteTalk address. Hosts outside your NetSuite account are called without your credentials.",
      placeholder: '/services/rest/record/v1/customer',
    },
    headers: {
      description:
        'For your NetSuite account, Authorization, Cookie and Prefer: transient are set for you and replace your own.',
    },
  },
});

const baseWithoutCredentials = createCustomApiCallAction({
  auth: netsuiteAuth,
  baseUrl: (auth) => (auth ? suiteTalkUrl({ accountId: auth.props.accountId }) : ''),
});

export const netsuiteCustomApiCall = createAction({
  auth: netsuiteAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const { data: target, error } = tryCatchSync(() =>
      resolveTarget({
        text: readUrl(context.propsValue),
        accountId: context.auth.props.accountId,
      })
    );
    if (error) {
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    const resolvedContext = {
      ...context,
      propsValue: { ...context.propsValue, url: { url: target.url } },
    };
    return target.isOwnAccount
      ? base.run(resolvedContext)
      : baseWithoutCredentials.run(resolvedContext);
  },
});

function suiteTalkUrl({ accountId }: { accountId: string }): string {
  return `https://${netsuiteHosts.suiteTalk({ accountId })}`;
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

function resolveTarget({ text, accountId }: { text: string; accountId: string }): Target {
  if (text === '') {
    throw new Error('URL is required.');
  }
  const parsed = parseUrl({ text, baseUrl: suiteTalkUrl({ accountId }) });
  const ownHost = netsuiteHosts.ownHost({ hostname: parsed.hostname, accountId });
  if (ownHost === null) {
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Use a path such as /services/rest/record/v1/customer, or a full https:// URL.');
    }
    return {
      url: `${parsed.origin}${parsed.pathname}${parsed.search}`,
      isOwnAccount: false,
    };
  }
  if (parsed.protocol !== 'https:' || parsed.port !== '') {
    throw new Error(
      `Use https://${ownHost} without a port, so your NetSuite credentials are sent safely.`
    );
  }
  return {
    url: `https://${ownHost}${parsed.pathname}${parsed.search}`,
    isOwnAccount: true,
  };
}

function parseUrl({ text, baseUrl }: { text: string; baseUrl: string }): URL {
  const isAbsolute = /^([a-z][a-z0-9+.-]*:)?\/\//i.test(text);
  const { data, error } = tryCatchSync(() =>
    isAbsolute ? new URL(text, baseUrl) : new URL(`${baseUrl}/${text.replace(/^\//, '')}`)
  );
  if (error) {
    throw new Error(
      `"${text}" is not a valid URL. Use a path such as /services/rest/record/v1/customer, or a full https:// URL.`
    );
  }
  return data;
}

type Target = {
  url: string;
  isOwnAccount: boolean;
};
