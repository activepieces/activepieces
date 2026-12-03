import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { microsoftSharePointClient } from '../src/lib/common/client';
import { getGraphBaseUrl, microsoftCloudProperty } from '../src/lib/common/microsoft-cloud';

const DOD_CLOUD = 'login.microsoftonline.us:443';
const TOKEN = 'test-token';
const captured: { url: string; method: string; authorization: string | null }[] = [];

beforeEach(() => {
  captured.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      captured.push({ url, method: init?.method ?? 'GET', authorization: new Headers(init?.headers).get('authorization') });
      return new Response(JSON.stringify({ id: 'graph-id', value: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cloud options', () => {
  it('keeps the existing stored values and adds a distinct DoD value', () => {
    expect(microsoftCloudProperty.options.options.map((option) => [option.label, option.value])).toEqual([
      ['Commercial (Global)', 'login.microsoftonline.com'],
      ['US Government (GCC High)', 'login.microsoftonline.us'],
      ['US Government (DoD)', DOD_CLOUD],
    ]);
  });

  it('maps each cloud to its Graph root', () => {
    expect(getGraphBaseUrl('login.microsoftonline.com')).toBe('https://graph.microsoft.com');
    expect(getGraphBaseUrl('login.microsoftonline.us')).toBe('https://graph.microsoft.us');
    expect(getGraphBaseUrl(DOD_CLOUD)).toBe('https://dod-graph.microsoft.us');
    expect(getGraphBaseUrl(undefined)).toBe('https://graph.microsoft.com');
  });
});

describe('DoD requests', () => {
  it('sends Graph calls to dod-graph with the bearer token', async () => {
    const client = microsoftSharePointClient.create({
      auth: { type: AppConnectionType.OAUTH2, access_token: TOKEN, props: { cloud: DOD_CLOUD } },
    });
    await client.api('/sites/root').get();
    expect(captured).toEqual([
      { url: 'https://dod-graph.microsoft.us/v1.0/sites/root', method: 'GET', authorization: `Bearer ${TOKEN}` },
    ]);
  });
});
