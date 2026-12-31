import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { twentyAuth } from '../auth';
import { twentyClient } from '../common/client';

const base = createCustomApiCallAction({
  baseUrl: (auth) => (auth ? twentyClient.baseUrl({ auth }) : ''),
  auth: twentyAuth,
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.props.api_key.trim()}`,
  }),
  props: {
    url: {
      description:
        'Full URL, or a path relative to your Twenty instance URL. Other hosts are called without your API key.',
      placeholder: '/rest/people',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  baseUrl: (auth) => (auth ? twentyClient.baseUrl({ auth }) : ''),
  auth: twentyAuth,
});

export const twentyCustomApiCall = createAction({
  auth: twentyAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send a raw authenticated request to the Twenty REST API for endpoints no other step covers. The API key is sent only to the connected Twenty server; a full URL on another host is called without it. Whether a retry is safe depends on the method and endpoint.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const connectionUrl = twentyClient.baseUrl({ auth: context.auth });
    const target = classifyUrl({ url: readUrl(context.propsValue), connectionUrl });
    if (target === 'refused') {
      const error = new Error(
        `Your Twenty API key is not sent over http. Use a path such as /rest/people, or a full https URL under ${connectionUrl}.`
      );
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    return target === 'twenty' ? base.run(context) : baseWithoutKey.run(context);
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

function classifyUrl({ url, connectionUrl }: { url: string; connectionUrl: string }): UrlTarget {
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return 'twenty';
  }
  const target = parseUrl(url);
  const connection = parseUrl(connectionUrl);
  if (!target || !connection) {
    return 'other';
  }
  const bothOnCloud = isTwentyCloudHost(target) && isTwentyCloudHost(connection);
  if (target.hostname !== connection.hostname && !bothOnCloud) {
    return 'other';
  }
  const allowsHttp = connection.protocol === 'http:' && !isTwentyCloudHost(target);
  return target.protocol === 'https:' || allowsHttp ? 'twenty' : 'refused';
}

function parseUrl(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

function isTwentyCloudHost(url: URL): boolean {
  return url.hostname.endsWith('.twenty.com');
}

type UrlTarget = 'twenty' | 'other' | 'refused';
