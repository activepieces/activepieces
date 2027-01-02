import { beforeEach, describe, expect, it, vi } from 'vitest';
import { searchAction } from '../src/lib/actions/search';
import { fetchAction } from '../src/lib/actions/fetch';
import { runAgentAction } from '../src/lib/actions/run-agent';
import { tinyfish } from '../src/index';
import { tinyfishAuth } from '../src/lib/auth';
import { fail, lastRequest, ok, runAction, sendRequest } from './helpers';

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  const { mockHttpClient } = await import('./helpers');
  return { ...actual, ...mockHttpClient() };
});

beforeEach(() => {
  sendRequest.mockReset();
});

function validateKey(auth: string) {
  return tinyfishAuth.validate?.({
    auth,
    server: {
      apiUrl: 'http://localhost:3000',
      publicUrl: 'http://localhost:4200',
      mintOidcToken: async () => 'oidc-token',
    },
  });
}

const SEARCH_RESPONSE = {
  query: 'web automation',
  results: [
    { position: 1, site_name: 'example.com', title: 'Example', snippet: 'A page', url: 'https://example.com' },
  ],
  total_results: 1,
  page: 0,
};

describe('piece definition', () => {
  it('registers search, fetch, run agent and a custom API call', () => {
    expect(Object.keys(tinyfish.actions())).toEqual(['search', 'fetch', 'run_agent', 'custom_api_call']);
  });
});

describe('auth', () => {
  it('validates the key with a free search and sends it in X-API-Key', async () => {
    ok({ body: SEARCH_RESPONSE });
    await expect(validateKey('sk-tinyfish-good')).resolves.toEqual({ valid: true });
    const req = lastRequest();
    expect(req.method).toBe('GET');
    expect(req.url).toBe('https://api.search.tinyfish.ai/');
    expect(req.headers['X-API-Key']).toBe('sk-tinyfish-good');
    expect(req.queryParams).toEqual({ query: 'tinyfish' });
  });

  it('reports an invalid key', async () => {
    fail({ status: 401, body: { error: { code: 'INVALID_API_KEY' } } });
    await expect(validateKey('sk-tinyfish-bad')).resolves.toEqual({ valid: false, error: 'Invalid API key' });
  });
});

describe('search', () => {
  it('sends only the query when no filter is set', async () => {
    ok({ body: SEARCH_RESPONSE });
    const result = await runAction({ action: searchAction, propsValue: { query: '  web automation  ' } as never });
    expect(result).toEqual(SEARCH_RESPONSE);
    const req = lastRequest();
    expect(req.url).toBe('https://api.search.tinyfish.ai/');
    expect(req.method).toBe('GET');
    expect(req.queryParams).toEqual({ query: 'web automation' });
    expect(req.headers['X-API-Key']).toBe('sk-tinyfish-test');
  });

  it('maps every filter to the documented query parameters', async () => {
    ok({ body: SEARCH_RESPONSE });
    await runAction({
      action: searchAction,
      propsValue: {
        query: 'ai news',
        purpose: 'weekly digest',
        domain_type: 'news',
        include_domains: ['reuters.com', ' ', 'apnews.com '],
        exclude_domains: ['pinterest.com'],
        location: 'GB',
        language: 'en',
        after_date: '2026-01-01',
        before_date: '2026-02-01',
        page: 2,
      } as never,
    });
    expect(lastRequest().queryParams).toEqual({
      query: 'ai news',
      purpose: 'weekly digest',
      domain_type: 'news',
      include_domains: 'reuters.com,apnews.com',
      exclude_domains: 'pinterest.com',
      location: 'GB',
      language: 'en',
      after_date: '2026-01-01',
      before_date: '2026-02-01',
      page: '2',
    });
  });

  it('sends recency as a string and page 0', async () => {
    ok({ body: SEARCH_RESPONSE });
    await runAction({ action: searchAction, propsValue: { query: 'q', recency_minutes: 60, page: 0 } as never });
    expect(lastRequest().queryParams).toEqual({ query: 'q', recency_minutes: '60', page: '0' });
  });

  it('rejects recency combined with a date bound before calling the API', async () => {
    await expect(
      runAction({ action: searchAction, propsValue: { query: 'q', recency_minutes: 60, after_date: '2026-01-01' } as never }),
    ).rejects.toThrow('Recency cannot be combined');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('rejects an empty query', async () => {
    await expect(runAction({ action: searchAction, propsValue: { query: '   ' } as never })).rejects.toThrow(
      'A search query is required.',
    );
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

describe('fetch', () => {
  const FETCH_RESPONSE = {
    results: [{ url: 'https://example.com', title: 'Example', text: '# Example', format: 'markdown' }],
    errors: [{ url: 'https://example.com/missing', error: 'page_not_found', status: 404 }],
  };

  it('posts the URLs with markdown by default and returns per-URL errors', async () => {
    ok({ body: FETCH_RESPONSE });
    const result = await runAction({
      action: fetchAction,
      propsValue: { urls: ['https://example.com', '', 'https://example.com/missing'] } as never,
    });
    expect(result).toEqual(FETCH_RESPONSE);
    const req = lastRequest();
    expect(req.method).toBe('POST');
    expect(req.url).toBe('https://api.fetch.tinyfish.ai/');
    expect(req.headers['X-API-Key']).toBe('sk-tinyfish-test');
    expect(req.body).toEqual({ urls: ['https://example.com', 'https://example.com/missing'], format: 'markdown' });
  });

  it('passes format, link options and purpose', async () => {
    ok({ body: FETCH_RESPONSE });
    await runAction({
      action: fetchAction,
      propsValue: {
        urls: ['https://example.com'],
        format: 'html',
        links: true,
        image_links: true,
        purpose: 'pricing research',
      } as never,
    });
    expect(lastRequest().body).toEqual({
      urls: ['https://example.com'],
      format: 'html',
      links: true,
      image_links: true,
      purpose: 'pricing research',
    });
  });

  it('rejects more than 10 URLs and an empty list', async () => {
    const urls = Array.from({ length: 11 }, (_, i) => `https://example.com/${i}`);
    await expect(runAction({ action: fetchAction, propsValue: { urls } as never })).rejects.toThrow('at most 10');
    await expect(runAction({ action: fetchAction, propsValue: { urls: [' '] } as never })).rejects.toThrow(
      'At least one URL is required.',
    );
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

describe('run agent', () => {
  const RUN = { status: 'COMPLETED', run_id: 'run_1', result: { products: [] }, error: null, num_of_steps: 4 };

  it('posts url and goal to the synchronous run endpoint', async () => {
    ok({ body: RUN });
    const result = await runAction({
      action: runAgentAction,
      propsValue: { url: ' https://scrapeme.live/shop ', goal: 'List the first 2 products' } as never,
    });
    expect(result).toEqual(RUN);
    const req = lastRequest();
    expect(req.method).toBe('POST');
    expect(req.url).toBe('https://agent.tinyfish.ai/v1/automation/run');
    expect(req.headers['X-API-Key']).toBe('sk-tinyfish-test');
    expect(req.body).toEqual({ url: 'https://scrapeme.live/shop', goal: 'List the first 2 products' });
  });

  it('sets the browser profile and a proxy country', async () => {
    ok({ body: RUN });
    await runAction({
      action: runAgentAction,
      propsValue: { url: 'https://a.com', goal: 'g', browser_profile: 'stealth', proxy_country: ' jp ' } as never,
    });
    expect(lastRequest().body).toEqual({
      url: 'https://a.com',
      goal: 'g',
      browser_profile: 'stealth',
      proxy_config: { enabled: true, country_code: 'JP' },
    });
  });
});
