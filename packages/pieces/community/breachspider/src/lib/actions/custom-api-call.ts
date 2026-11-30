import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { breachspiderAuth } from '../auth';
import { BASE_URL, apiKeyOf, authHeaders, isRecord } from '../common/client';

export const breachspiderCustomApiCallAction = createCustomApiCallAction({
  auth: breachspiderAuth,
  baseUrl: () => BASE_URL,
  // The key is attached only to requests for the BreachSpider API: an absolute URL on any other host is refused
  // before anything is sent.
  authMapping: async (auth, propsValue) => {
    assertBreachSpiderUrl(urlOf(propsValue));
    return authHeaders(apiKeyOf(auth));
  },
});

export function assertBreachSpiderUrl(url: string): void {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return; // a path relative to the BreachSpider API
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('The URL is not valid.');
  }
  const base = new URL(BASE_URL);
  const onBreachSpider =
    parsed.protocol === base.protocol &&
    parsed.host === base.host &&
    parsed.username === '' &&
    parsed.password === '' &&
    (parsed.pathname === base.pathname ||
      parsed.pathname.startsWith(`${base.pathname}/`));
  if (!onBreachSpider) {
    throw new Error(
      `Custom API Call sends your BreachSpider key only to ${BASE_URL}. Use a path relative to it, or a URL that starts with ${BASE_URL}/.`
    );
  }
}

function urlOf(propsValue: unknown): string {
  const url = isRecord(propsValue) ? propsValue['url'] : undefined;
  return isRecord(url) && typeof url['url'] === 'string'
    ? url['url'].trim()
    : '';
}
