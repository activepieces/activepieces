import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';

const baseUrl = (auth?: { username: string }) => (auth ? freshsalesClient.getBaseUrl(auth.username) : '');

const base = createCustomApiCallAction({
  auth: freshsalesAuth,
  baseUrl,
  authMapping: async (auth) => ({
    Authorization: `Token token=${auth.password.trim()}`,
  }),
  props: {
    url: {
      description:
        'Full URL, or a path after <alias>.myfreshworks.com/crm/sales/api. Other hosts are called without your API key.',
      placeholder: '/contacts/16000123456',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: freshsalesAuth,
  baseUrl,
});

export const freshsalesCustomApiCall = createAction({
  auth: freshsalesAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const typedUrl = readUrl(context.propsValue.url);
    if (typedUrl === undefined) {
      return base.run(context);
    }
    const { url, sendsKey } = resolveTarget({ url: typedUrl, alias: context.auth.username });
    const request = {
      ...context,
      propsValue: { ...context.propsValue, url: { ...context.propsValue.url, url } },
    };
    return sendsKey ? base.run(request) : baseWithoutKey.run(request);
  },
});

function readUrl(field: unknown): string | undefined {
  return freshsalesClient.isRecord(field) && typeof field['url'] === 'string'
    ? field['url'].trim()
    : undefined;
}

function resolveTarget({ url, alias }: { url: string; alias: string }): { url: string; sendsKey: boolean } {
  if (!/^https?:\/\//i.test(url)) {
    return { url, sendsKey: true };
  }
  const { host, origin } = new URL(freshsalesClient.getBaseUrl(alias));
  const secureUrl = url.replace(/^https?:\/\//i, 'https://');
  const target = URL.canParse(secureUrl) ? new URL(secureUrl) : undefined;
  if (target?.host === host) {
    const hasLogin = target.username !== '' || target.password !== '';
    return { url: secureUrl, sendsKey: target.origin === origin && !hasLogin };
  }
  return { url: url.replace(/^https?:\/\//i, (scheme) => scheme.toLowerCase()), sendsKey: false };
}
