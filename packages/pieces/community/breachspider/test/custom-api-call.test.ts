import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpMethod } from '@activepieces/pieces-common';
import {
  assertBreachSpiderUrl,
  breachspiderCustomApiCallAction,
} from '../src/lib/actions/custom-api-call';
import { API_KEY, stubFetch } from './helpers';

afterEach(() => vi.unstubAllGlobals());

function run(url: string) {
  return breachspiderCustomApiCallAction.run(
    Object.assign(Object.create(null), {
      auth: { type: 'SECRET_TEXT', secret_text: API_KEY },
      propsValue: {
        method: HttpMethod.GET,
        url: { url },
        headers: {},
        queryParams: {},
        failsafe: false,
      },
      files: {},
    })
  );
}

describe('Custom API Call', () => {
  test('sends the key to a path relative to the BreachSpider API', async () => {
    const seen = stubFetch(() => ({ body: { data: {} } }));
    await run('/v1/catalog/vendors');
    expect(seen[0].url).toBe('https://breachspider.com/api/v1/catalog/vendors');
    expect(seen[0].headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
  });

  test.each([
    'https://example.com/api/v1/cves',
    'https://breachspider.com.example.com/api/v1/cves',
    'https://user:pw@breachspider.com/api/v1/cves',
    'http://breachspider.com/api/v1/cves',
    'https://breachspider.com/apix',
  ])('refuses %s before sending the key', async (url) => {
    const seen = stubFetch(() => ({ body: {} }));
    expect(() => assertBreachSpiderUrl(url)).toThrow();
    await expect(run(url)).rejects.toThrow();
    expect(seen).toHaveLength(0);
  });

  test('accepts an absolute URL on the API', () => {
    expect(() =>
      assertBreachSpiderUrl('https://breachspider.com/api/v1/cves/kev')
    ).not.toThrow();
  });
});
