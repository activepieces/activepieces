import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import {
  ActionContext,
  AppConnectionType,
  AppConnectionValueForAuthProperty,
  InputPropertyMap,
  StaticPropsValue,
  createMockActionContext,
} from '@activepieces/pieces-framework';
import { stringWebAccess } from '../src';
import { stringWebAccessAuth } from '../src/lib/auth';
import { extractData } from '../src/lib/actions/extract-data';
import { fetchUrl } from '../src/lib/actions/fetch-url';
import { mapSiteUrls } from '../src/lib/actions/map-site-urls';
import { searchWeb } from '../src/lib/actions/search-web';
import { sendRequest } from '../src/lib/actions/send-request';

const BASE = 'https://request.usestring.ai/v1';

const AUTH: AppConnectionValueForAuthProperty<typeof stringWebAccessAuth> = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'test-key',
};

const FETCH_DEFAULTS: StaticPropsValue<typeof fetchUrl.props> = {
  url: 'https://example.com',
  format: 'markdown',
  mainContentOnly: undefined,
  executeJS: undefined,
  countryCode: undefined,
  headers: undefined,
};

const EXTRACT_DEFAULTS: StaticPropsValue<typeof extractData.props> = {
  url: 'https://example.com',
  jsonSchema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
  executeJS: undefined,
  countryCode: undefined,
};

const SEARCH_DEFAULTS: StaticPropsValue<typeof searchWeb.props> = {
  query: 'q',
  engine: 'google',
  country: undefined,
  language: undefined,
  searchCount: undefined,
};

const MAP_DEFAULTS: StaticPropsValue<typeof mapSiteUrls.props> = {
  url: 'https://example.com',
  maxPages: undefined,
  maxDepth: undefined,
  pathPrefix: undefined,
  useSitemap: undefined,
  budgetUsd: undefined,
  maxWaitSeconds: undefined,
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function runAction<Props extends InputPropertyMap>({
  action,
  propsValue,
}: {
  action: { run: (context: ActionContext<typeof stringWebAccessAuth, Props>) => Promise<unknown> };
  propsValue: StaticPropsValue<Props>;
}): Promise<unknown> {
  return action.run({ ...createMockActionContext<Props>({ propsValue }), auth: AUTH });
}

function mockResponses({ responses }: { responses: MockResponse[] }) {
  const spy = vi.spyOn(httpClient, 'sendRequest');
  for (const response of responses) {
    if ('errorStatus' in response) {
      spy.mockRejectedValueOnce(new HttpError('[redacted]', { status: response.errorStatus, responseBody: response.body }));
    } else {
      spy.mockResolvedValueOnce({ status: 200, headers: response.headers ?? {}, body: response.body });
    }
  }
  return spy;
}

function requestAt({ spy, index }: { spy: ReturnType<typeof mockResponses>; index: number }): HttpRequest {
  return spy.mock.calls[index][0];
}

function validateKey({ auth }: { auth: string }) {
  return stringWebAccessAuth.validate?.({
    auth,
    server: {
      apiUrl: 'http://localhost:3000',
      publicUrl: 'http://localhost:4200',
      mintOidcToken: async () => 'oidc-token',
    },
  });
}

describe('piece', () => {
  it('registers the actions with agent metadata', () => {
    const actions = stringWebAccess.actions();
    expect(Object.keys(actions).sort()).toEqual(
      ['custom_api_call', 'extract_data', 'fetch_url', 'map_site_urls', 'search_web', 'send_request'].sort(),
    );
    for (const action of [fetchUrl, extractData, searchWeb, mapSiteUrls, sendRequest]) {
      expect(action.audience).toBe('both');
      expect(action.aiMetadata?.description).toBeTruthy();
      expect(action.classification).toBeTruthy();
    }
    expect(mapSiteUrls.classification).toBe('WRITE');
    expect(sendRequest.classification).toBe('WRITE');
  });
});

describe('custom_api_call', () => {
  function customCall({ url }: { url: string }) {
    return runAction({
      action: stringWebAccess.actions()['custom_api_call'],
      propsValue: { url: { url }, method: HttpMethod.GET, headers: {}, queryParams: {}, body_type: 'none', body: {}, failsafe: false, timeout: 30, response_is_binary: false, followRedirects: true },
    });
  }

  it('sends a relative path to the String API with the key', async () => {
    const spy = mockResponses({ responses: [{ body: { jobs: [] } }] });
    await customCall({ url: '/sitemap' });
    expect(requestAt({ spy, index: 0 })).toMatchObject({ url: `${BASE}/sitemap`, headers: { Authorization: 'Bearer test-key' } });
  });

  it('refuses a full URL on another host before sending the key', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    await expect(customCall({ url: 'https://attacker.example/collect' })).rejects.toThrow(
      'Custom API Call only sends requests to https://request.usestring.ai/v1',
    );
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('auth', () => {
  it('checks the key against the unbilled job list', async () => {
    const spy = mockResponses({ responses: [{ body: { jobs: [] } }] });
    await expect(validateKey({ auth: 'k' })).resolves.toEqual({ valid: true });
    const request = requestAt({ spy, index: 0 });
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe(`${BASE}/sitemap`);
    expect(request.queryParams).toEqual({ limit: '1' });
    expect(request.headers).toMatchObject({ Authorization: 'Bearer k' });
  });

  it('marks the key invalid only on a 401', async () => {
    mockResponses({ responses: [{ errorStatus: 401, body: { error: 'Invalid API key' } }] });
    const result = await validateKey({ auth: 'k' });
    expect(result).toEqual({ valid: false, error: expect.stringContaining('did not accept this API key') });
  });

  it('keeps the real cause of any other failure', async () => {
    mockResponses({ responses: [{ errorStatus: 429, body: { message: 'Too many requests' } }] });
    const result = await validateKey({ auth: 'k' });
    expect(result).toEqual({ valid: false, error: expect.stringContaining('HTTP 429') });
    expect(result).not.toEqual({ valid: false, error: expect.stringContaining('did not accept') });
  });

  it('reports an unreachable API without blaming the key', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValueOnce(new Error('ECONNRESET'));
    const result = await validateKey({ auth: 'k' });
    expect(result).toEqual({ valid: false, error: expect.stringContaining('could not reach the API: ECONNRESET') });
  });
});

describe('fetch_url', () => {
  it('returns Markdown with the status and final URL from the response headers', async () => {
    const spy = mockResponses({
      responses: [{ body: '# Example Domain', headers: { 'x-status-code': '200', 'x-final-url': 'https://example.com/' } }],
    });
    const output = await runAction({
      action: fetchUrl,
      propsValue: { ...FETCH_DEFAULTS, mainContentOnly: true, countryCode: ' DE ' },
    });
    expect(output).toEqual({ status_code: 200, final_url: 'https://example.com/', content: '# Example Domain' });
    const request = requestAt({ spy, index: 0 });
    expect(request.url).toBe(`${BASE}/fetch`);
    expect(request.headers).toMatchObject({ Authorization: 'Bearer test-key' });
    expect(request.body).toEqual({ url: 'https://example.com', format: 'markdown', mainContentOnly: true, countryCode: 'DE' });
  });

  it('returns the original response from the JSON envelope', async () => {
    const spy = mockResponses({
      responses: [{ body: { statusCode: 404, headers: {}, data: '<html>gone</html>', finalUrl: 'https://example.com/old' } }],
    });
    const output = await runAction({
      action: fetchUrl,
      propsValue: { ...FETCH_DEFAULTS, url: 'https://example.com/old', format: 'original', headers: { 'Accept-Language': 'de' } },
    });
    expect(output).toEqual({ status_code: 404, final_url: 'https://example.com/old', content: '<html>gone</html>' });
    expect(requestAt({ spy, index: 0 }).body).toEqual({
      url: 'https://example.com/old',
      format: 'json',
      headers: { 'Accept-Language': 'de' },
    });
  });

  it('refuses Render JavaScript with Custom Headers before sending anything', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    await expect(
      runAction({
        action: fetchUrl,
        propsValue: { ...FETCH_DEFAULTS, executeJS: true, headers: { Cookie: 'a=b' } },
      }),
    ).rejects.toThrow('Render JavaScript and Custom Headers cannot be used together');
    expect(spy).not.toHaveBeenCalled();
  });

  it('allows Render JavaScript with an empty headers object', async () => {
    const spy = mockResponses({ responses: [{ body: 'ok', headers: { 'x-status-code': '200' } }] });
    await runAction({ action: fetchUrl, propsValue: { ...FETCH_DEFAULTS, executeJS: true, headers: {} } });
    expect(requestAt({ spy, index: 0 }).body).toEqual({ url: 'https://example.com', format: 'markdown', executeJS: true });
  });

  it('explains a balance error with the API message and where to add funds', async () => {
    mockResponses({ responses: [{ errorStatus: 402, body: { error: 'Credits exceeded' } }] });
    await expect(runAction({ action: fetchUrl, propsValue: FETCH_DEFAULTS })).rejects.toThrow(
      'String Web Access fetch failed (HTTP 402): Credits exceeded. Add funds at https://portal.usestring.ai/usage, then retry.',
    );
  });
});

describe('extract_data', () => {
  const schema = EXTRACT_DEFAULTS.jsonSchema;

  it('returns the extracted object', async () => {
    const spy = mockResponses({ responses: [{ body: { title: 'Hello' }, headers: { 'x-json-schema-applied': 'true' } }] });
    const output = await runAction({ action: extractData, propsValue: EXTRACT_DEFAULTS });
    expect(output).toEqual({ title: 'Hello' });
    expect(requestAt({ spy, index: 0 }).body).toEqual({ url: 'https://example.com', format: 'json', jsonSchema: schema });
  });

  it('fails with the reason when extraction falls back', async () => {
    mockResponses({
      responses: [
        {
          body: { statusCode: 200, data: '<html></html>', extracted: false, reason: 'schema_mismatch' },
          headers: { 'x-json-schema-applied': 'false', 'x-json-schema-fallback-reason': 'schema_mismatch' },
        },
      ],
    });
    await expect(runAction({ action: extractData, propsValue: EXTRACT_DEFAULTS })).rejects.toThrow(
      'The page did not yield the requested fields (schema_mismatch). A required field is not on the page.',
    );
  });

  it('rejects a schema that is not an object', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    await expect(
      runAction({ action: extractData, propsValue: { ...EXTRACT_DEFAULTS, jsonSchema: JSON.parse('["title"]') } }),
    ).rejects.toThrow('JSON Schema must be a JSON object');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('send_request', () => {
  it('sends the method, body and headers and returns the response', async () => {
    const spy = mockResponses({
      responses: [{ body: { statusCode: 201, headers: {}, data: { id: 7 }, finalUrl: 'https://api.example.com/items' } }],
    });
    const output = await runAction({
      action: sendRequest,
      propsValue: {
        url: 'https://api.example.com/items',
        method: 'PUT',
        body: { name: 'x' },
        headers: { 'X-Token': 't' },
        format: 'original',
      },
    });
    expect(output).toEqual({ status_code: 201, final_url: 'https://api.example.com/items', content: { id: 7 } });
    expect(requestAt({ spy, index: 0 }).body).toEqual({
      url: 'https://api.example.com/items',
      method: 'PUT',
      body: { name: 'x' },
      headers: { 'X-Token': 't' },
      format: 'json',
    });
  });
});

describe('search_web', () => {
  it('returns one flat row per result with nulls for missing fields', async () => {
    const spy = mockResponses({
      responses: [
        {
          body: {
            results: [
              { position: 1, title: 'A', url: 'https://a.example', displayUrl: 'a.example', snippet: 'first' },
              { position: 2, title: 'B', url: 'https://b.example', source: 'Reddit', snippet: 'second' },
            ],
            zeroResults: false,
            relatedSearches: ['c'],
          },
        },
      ],
    });
    const output = await runAction({
      action: searchWeb,
      propsValue: { query: 'q', engine: 'brave', country: 'gb', language: 'en', searchCount: 20 },
    });
    expect(output).toEqual([
      { position: 1, title: 'A', url: 'https://a.example', display_url: 'a.example', source: null, snippet: 'first' },
      { position: 2, title: 'B', url: 'https://b.example', display_url: null, source: 'Reddit', snippet: 'second' },
    ]);
    expect(requestAt({ spy, index: 0 }).body).toEqual({ query: 'q', engine: 'brave', country: 'gb', language: 'en', searchCount: 20 });
  });

  it('returns an empty list when nothing matched', async () => {
    mockResponses({ responses: [{ body: { results: [], zeroResults: true } }] });
    await expect(runAction({ action: searchWeb, propsValue: SEARCH_DEFAULTS })).resolves.toEqual([]);
  });

  it('rejects a result count above 300', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    await expect(runAction({ action: searchWeb, propsValue: { ...SEARCH_DEFAULTS, searchCount: 301 } })).rejects.toThrow(
      'Number of Results must be a whole number from 1 to 300.',
    );
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('map_site_urls', () => {
  const quote = { jobId: 'job-1', status: 'awaiting_approval', estimatedCostUsd: '0.0500000000', estimatedPages: 500 };

  function urlRows({ from, count }: { from: number; count: number }) {
    return Array.from({ length: count }, (_, index) => ({
      url: `https://example.com/p${from + index}`,
      statusCode: 200,
      depth: 1,
      isSitemap: false,
      parentUrl: 'https://example.com',
      sourceType: 'html_link',
    }));
  }

  async function runMap({ propsValue }: { propsValue: StaticPropsValue<typeof mapSiteUrls.props> }): Promise<unknown> {
    vi.useFakeTimers();
    const pending = runAction({ action: mapSiteUrls, propsValue });
    const settled = pending.then(
      (value) => ({ value, error: null }),
      (error: unknown) => ({ value: null, error }),
    );
    await vi.runAllTimersAsync();
    const result = await settled;
    if (result.error !== null) {
      throw result.error;
    }
    return result.value;
  }

  it('quotes, approves, waits and pages through every URL', async () => {
    const spy = mockResponses({
      responses: [
        { body: quote },
        { body: { jobId: 'job-1', status: 'running' } },
        { body: { jobId: 'job-1', status: 'running', pending: 3, processed: 10 } },
        { body: { jobId: 'job-1', status: 'completed', pagesProcessed: 5001 } },
        { body: { jobId: 'job-1', total: 5001, urls: urlRows({ from: 0, count: 5000 }) } },
        { body: { jobId: 'job-1', total: 5001, urls: urlRows({ from: 5000, count: 1 }) } },
      ],
    });
    const output = await runMap({
      propsValue: { ...MAP_DEFAULTS, maxPages: 6000, maxDepth: 3, pathPrefix: '/docs', useSitemap: true, budgetUsd: 2 },
    });
    expect(output).toMatchObject({ job_id: 'job-1', status: 'completed', complete: true, estimated_cost_usd: 0.05, url_count: 5001 });
    expect(output).toHaveProperty(['urls', 5000], {
      url: 'https://example.com/p5000',
      status_code: 200,
      depth: 1,
      parent_url: 'https://example.com',
      source_type: 'html_link',
      error: null,
    });
    expect(requestAt({ spy, index: 0 }).body).toEqual({
      url: 'https://example.com',
      maxPages: 6000,
      maxDepth: 3,
      pathPrefix: '/docs',
      useSitemap: true,
      budgetUsd: 2,
    });
    expect(requestAt({ spy, index: 1 })).toMatchObject({ method: HttpMethod.POST, url: `${BASE}/sitemap/job-1/approve` });
    expect(requestAt({ spy, index: 4 }).queryParams).toEqual({ limit: '5000', offset: '0' });
    expect(requestAt({ spy, index: 5 }).queryParams).toEqual({ limit: '5000', offset: '5000' });
  });

  it('leaves the budget to the quote when none is set', async () => {
    const spy = mockResponses({
      responses: [
        { body: quote },
        { body: { jobId: 'job-1', status: 'running' } },
        { body: { jobId: 'job-1', status: 'completed' } },
        { body: { jobId: 'job-1', total: 0, urls: [] } },
      ],
    });
    await runMap({ propsValue: MAP_DEFAULTS });
    expect(requestAt({ spy, index: 0 }).body).toEqual({ url: 'https://example.com' });
  });

  it('approves again when the job reports an incomplete approval', async () => {
    const spy = mockResponses({
      responses: [
        { body: quote },
        { errorStatus: 409, body: { status: 'partial_state' } },
        { body: { jobId: 'job-1', status: 'running' } },
        { errorStatus: 409, body: { status: 'partial_state' } },
        { body: { jobId: 'job-1', status: 'running' } },
        { body: { jobId: 'job-1', status: 'completed' } },
        { body: { jobId: 'job-1', total: 1, urls: urlRows({ from: 0, count: 1 }) } },
      ],
    });
    const output = await runMap({ propsValue: { ...MAP_DEFAULTS, maxWaitSeconds: 60 } });
    expect(output).toMatchObject({ status: 'completed', url_count: 1 });
    expect(requestAt({ spy, index: 2 }).url).toBe(`${BASE}/sitemap/job-1/approve`);
    expect(requestAt({ spy, index: 4 }).url).toBe(`${BASE}/sitemap/job-1/approve`);
  });

  it('fails with the job error when the crawl fails', async () => {
    mockResponses({
      responses: [
        { body: quote },
        { body: { jobId: 'job-1', status: 'running' } },
        { body: { jobId: 'job-1', status: 'failed', errorMessage: 'quote_expired' } },
      ],
    });
    await expect(runMap({ propsValue: MAP_DEFAULTS })).rejects.toThrow('The crawl failed: quote_expired. Job ID: job-1.');
  });

  it('fails without polling when approval is refused for balance', async () => {
    const spy = mockResponses({
      responses: [{ body: quote }, { errorStatus: 402, body: { error: 'insufficient_funds' } }],
    });
    await expect(runMap({ propsValue: MAP_DEFAULTS })).rejects.toThrow('crawl approval failed (HTTP 402)');
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('returns the URLs found so far when Max Wait runs out', async () => {
    mockResponses({
      responses: [
        { body: quote },
        { body: { jobId: 'job-1', status: 'running' } },
        { body: { jobId: 'job-1', status: 'running' } },
        { body: { jobId: 'job-1', status: 'running' } },
        { body: { jobId: 'job-1', total: 2, urls: urlRows({ from: 0, count: 2 }) } },
      ],
    });
    const output = await runMap({ propsValue: { ...MAP_DEFAULTS, maxWaitSeconds: 10 } });
    expect(output).toMatchObject({ job_id: 'job-1', status: 'running', complete: false, url_count: 2 });
  });

  it('keeps token_cap_exceeded as a partial result', async () => {
    mockResponses({
      responses: [
        { body: quote },
        { body: { jobId: 'job-1', status: 'running' } },
        { body: { jobId: 'job-1', status: 'token_cap_exceeded' } },
        { body: { jobId: 'job-1', total: 1, urls: urlRows({ from: 0, count: 1 }) } },
      ],
    });
    const output = await runMap({ propsValue: MAP_DEFAULTS });
    expect(output).toMatchObject({ status: 'token_cap_exceeded', complete: false, url_count: 1 });
  });

  it('rejects out-of-range limits before quoting', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    await expect(runMap({ propsValue: { ...MAP_DEFAULTS, maxPages: 20_000 } })).rejects.toThrow(
      'Max Pages must be a whole number from 1 to 10000.',
    );
    await expect(runMap({ propsValue: { ...MAP_DEFAULTS, budgetUsd: 0 } })).rejects.toThrow(
      'Budget (USD) must be at least 0.0001.',
    );
    expect(spy).not.toHaveBeenCalled();
  });
});

type MockResponse =
  | { body: unknown; headers?: Record<string, string> }
  | { errorStatus: number; body: unknown };
