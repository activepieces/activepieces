import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Microsoft365PlannerAuthValue } from '../src/lib/common/types';
import { microsoft365PlannerAuth, microsoftCloudProperty } from '../src/lib/auth';
import { microsoft365PlannerClient } from '../src/lib/common/client';

const DOD_CLOUD = 'login.microsoftonline.us:443';
const TOKEN = 'test-token';
const captured: { url: string; method: string; authorization: string | null }[] = [];

function connection(cloud: string): Microsoft365PlannerAuthValue {
  return { type: AppConnectionType.OAUTH2, access_token: TOKEN, props: { cloud } };
}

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
    expect(microsoft365PlannerClient.baseUrl({ auth: connection('login.microsoftonline.com') })).toBe('https://graph.microsoft.com');
    expect(microsoft365PlannerClient.baseUrl({ auth: connection('login.microsoftonline.us') })).toBe('https://graph.microsoft.us');
    expect(microsoft365PlannerClient.baseUrl({ auth: connection(DOD_CLOUD) })).toBe('https://dod-graph.microsoft.us');
  });

  it('keeps the sign-in host in the token URL', () => {
    expect(microsoft365PlannerAuth.tokenUrl.startsWith('https://{cloud}/')).toBe(true);
  });
});

describe('DoD requests', () => {
  it('sends Graph calls to dod-graph with the bearer token', async () => {
    await microsoft365PlannerClient.create({ auth: connection(DOD_CLOUD) }).api('/me').get();
    expect(captured).toEqual([
      { url: 'https://dod-graph.microsoft.us/v1.0/me', method: 'GET', authorization: `Bearer ${TOKEN}` },
    ]);
  });
});
