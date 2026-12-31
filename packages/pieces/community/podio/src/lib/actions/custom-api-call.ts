import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { podioAuth } from '../auth';
import { podioClient } from '../common/client';

const base = createCustomApiCallAction({
  auth: podioAuth,
  baseUrl: () => podioClient.baseUrl(),
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.access_token}`,
  }),
  props: {
    url: {
      description: 'Full URL, or a path relative to https://api.podio.com',
      placeholder: '/org/',
    },
  },
});

export const podioCustomApiCall = createAction({
  auth: podioAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends any request to the Podio API with the connection access token, for endpoints the other actions do not cover. Returns the status, headers and body. Can change data depending on the method and endpoint.',
    idempotent: false,
  },
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status Code', format: 'number' },
      { key: 'body', label: 'Body' },
    ],
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  async run(context) {
    assertAllowed({ url: String(context.propsValue.url?.['url'] ?? '') });
    return await base.run(context);
  },
});

function assertAllowed({ url }: { url: string }): void {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return;
  }
  const parsed = parseUrl({ url });
  const isPodioHost = parsed !== undefined && (parsed.hostname === 'podio.com' || parsed.hostname.endsWith('.podio.com'));
  if (parsed === undefined || parsed.protocol !== 'https:' || !isPodioHost || parsed.username || parsed.password) {
    throw new Error('The URL must be an https address on podio.com, so your Podio access is not sent anywhere else.');
  }
}

function parseUrl({ url }: { url: string }): URL | undefined {
  try {
    return new URL(url, podioClient.baseUrl());
  } catch {
    return undefined;
  }
}

export const podioCustomApiCallUrl = { assertAllowed };
