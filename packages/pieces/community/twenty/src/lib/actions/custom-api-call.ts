import { createCustomApiCallAction } from '@activepieces/pieces-common';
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
      description: 'Full URL, or a path relative to your Twenty instance URL.',
      placeholder: '/rest/people',
    },
  },
});

export const twentyCustomApiCall = createAction({
  auth: twentyAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send a raw authenticated request to the Twenty REST API for endpoints no other step covers. The URL must stay on the connected Twenty instance. Whether a retry is safe depends on the method and endpoint.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status Code', format: 'number' },
      { key: 'body', label: 'Body' },
    ],
  },
  async run(context) {
    assertOnTwentyInstance({
      url: readUrl(context.propsValue),
      connectionUrl: twentyClient.baseUrl({ auth: context.auth }),
    });
    return base.run(context);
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

function assertOnTwentyInstance({ url, connectionUrl }: { url: string; connectionUrl: string }): void {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return;
  }
  const allowed = parseUrl({ url: connectionUrl });
  const target = parseUrl({ url, base: url.startsWith('//') ? allowed?.href : undefined });
  if (allowed && target && target.username === '' && target.password === '') {
    if (target.origin === allowed.origin) {
      return;
    }
    if (isTwentyCloudHost(allowed) && isTwentyCloudHost(target) && target.protocol === 'https:' && target.port === '') {
      return;
    }
  }
  const cloudHint = allowed && isTwentyCloudHost(allowed) ? ' or another https://*.twenty.com address' : '';
  throw new Error(
    `Custom API Call only sends your Twenty API key to ${connectionUrl}${cloudHint}. Use a path such as /rest/people, or a full URL under that address.`
  );
}

function parseUrl({ url, base }: { url: string; base?: string }): URL | undefined {
  try {
    return new URL(url, base);
  } catch {
    return undefined;
  }
}

function isTwentyCloudHost(url: URL): boolean {
  return url.hostname.endsWith(TWENTY_CLOUD_SUFFIX);
}

const TWENTY_CLOUD_SUFFIX = '.twenty.com';
