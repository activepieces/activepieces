import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { youtrackAuth } from '../auth';
import { youtrackClient } from '../common/client';

const sharedProps = {
  url: {
    description: 'A path under /api, or a full URL. Only YouTrack gets your token.',
    placeholder: '/issues?fields=idReadable,summary',
  },
  queryParams: {
    description: 'Appended as ?key=value. Without "fields", YouTrack returns only IDs.',
  },
};

const base = createCustomApiCallAction({
  baseUrl: (auth) => (auth ? youtrackClient.normalizeBaseUrl(auth.props.baseUrl) + '/api' : ''),
  auth: youtrackAuth,
  authMapping: async (auth) => ({
    Authorization: 'Bearer ' + String(auth.props.apiToken).trim(),
  }),
  props: sharedProps,
});

const baseWithoutToken = createCustomApiCallAction({
  baseUrl: (auth) => (auth ? youtrackClient.normalizeBaseUrl(auth.props.baseUrl) + '/api' : ''),
  auth: youtrackAuth,
  props: sharedProps,
});

export const youtrackCustomApiCall = createAction({
  auth: youtrackAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send a raw authenticated request to the YouTrack REST API for endpoints no other step covers. The permanent token is sent only to the connected YouTrack server; a full URL on another host is called without it. Whether a retry is safe depends on the method and endpoint.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const connectionUrl = youtrackClient.normalizeBaseUrl(context.auth.props.baseUrl);
    const target = classifyUrl({ url: readUrl(context.propsValue), connectionUrl });
    if (target === 'refused') {
      const error = new Error(
        'Your YouTrack token is not sent over http. Use a path such as /issues, or a full https URL.'
      );
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    return target === 'youtrack' ? base.run(context) : baseWithoutToken.run(context);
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
    return 'youtrack';
  }
  const target = parseUrl(url);
  const connection = parseUrl(connectionUrl);
  if (!target || !connection || target.hostname !== connection.hostname) {
    return 'other';
  }
  return target.protocol === 'https:' || connection.protocol === 'http:' ? 'youtrack' : 'refused';
}

function parseUrl(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

type UrlTarget = 'youtrack' | 'other' | 'refused';
