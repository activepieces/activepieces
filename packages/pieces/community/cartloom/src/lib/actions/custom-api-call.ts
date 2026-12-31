import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { cartloomBaseUrl } from '../api';
import { cartloomAuth, CartloomAuthType } from '../auth';

const CARTLOOM_HOST_SUFFIX = '.cartloom.com';

const baseUrl = (auth?: { props: CartloomAuthType }) =>
  auth ? cartloomBaseUrl(auth.props.domain) : '';

const base = createCustomApiCallAction({
  auth: cartloomAuth,
  baseUrl,
  authMapping: async (auth) => ({
    'X-API-KEY': auth.props.apiKey,
  }),
  props: {
    url: {
      description:
        "Full URL, or a path relative to your store's /api address. Other hosts are called without your API key.",
      placeholder: '/products/list',
    },
    headers: {
      description:
        'Your API key is added for you. For form fields, set Content-Type to application/x-www-form-urlencoded and use a JSON body.',
    },
    followRedirects: {
      description:
        'Follow 3xx redirects instead of returning them as the response. Your API key is sent to the new address too.',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: cartloomAuth,
  baseUrl,
});

export const cartloomCustomApiCall = createAction({
  auth: cartloomAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      "Send any request to the Cartloom API with this connection. Relative paths resolve to the store's https://<domain>.cartloom.com/api address. The API key is sent only to that store host, always over https; a full URL on another host is called without it. Returns the HTTP status, headers and body. Whether a retry is safe depends on the method and endpoint.",
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const { url, sendsKey } = resolveTarget({
      url: readUrl(context.propsValue),
      domain: context.auth.props.domain,
    });
    const resolved = {
      ...context,
      propsValue: { ...context.propsValue, url: { url } },
    };
    return sendsKey ? base.run(resolved) : baseWithoutKey.run(resolved);
  },
});

function readUrl(propsValue: unknown): string {
  if (
    typeof propsValue !== 'object' ||
    propsValue === null ||
    !('url' in propsValue)
  ) {
    return '';
  }
  const field = propsValue.url;
  if (typeof field !== 'object' || field === null || !('url' in field)) {
    return '';
  }
  return typeof field.url === 'string' ? field.url.trim() : '';
}

function resolveTarget({ url, domain }: { url: string; domain: string }): {
  url: string;
  sendsKey: boolean;
} {
  const storeHost = parseUrl(cartloomBaseUrl(domain))?.hostname;
  const isStoreKnown = storeHost?.endsWith(CARTLOOM_HOST_SUFFIX) === true;
  if (!/^https?:\/\//i.test(url)) {
    return { url, sendsKey: isStoreKnown };
  }
  const target = parseUrl(url);
  if (!isStoreKnown || target?.hostname !== storeHost) {
    return { url, sendsKey: false };
  }
  target.protocol = 'https:';
  return { url: target.toString(), sendsKey: true };
}

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}
