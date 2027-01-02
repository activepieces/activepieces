import { createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { findScrapersAction } from '../src/lib/actions/find-scrapers';
import { getScraperResultsAction } from '../src/lib/actions/get-scraper-results';
import { readWebPageAction } from '../src/lib/actions/read-web-page';
import { runScraperAction } from '../src/lib/actions/run-scraper';
import { searchWebAction } from '../src/lib/actions/search-web';
import { brightDataApiCall } from '../src/lib/common/api-call';
import { brightDataProps } from '../src/lib/common/props';

const auth = { type: 'SECRET_TEXT', secret_text: 'test-key' };
const fetchMock = vi.fn<(url: string, init: { method: string; body?: string; headers: Record<string, string> }) => Promise<Response>>();

function reply(body: unknown, { status = 200, headers = {} }: { status?: number; headers?: Record<string, string> } = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
}

function sentBody(call: number) {
  return JSON.parse(fetchMock.mock.calls[call][1].body ?? 'null');
}

async function run(action: { run: (ctx: never) => Promise<unknown> }, propsValue: Record<string, unknown>) {
  const result = action.run({ ...createMockActionContext({ propsValue }), auth } as never);
  result.catch(() => undefined);
  await vi.advanceTimersByTimeAsync(120_000);
  return result;
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.useFakeTimers();
});

afterEach(() => {
  fetchMock.mockReset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Search the Web', () => {
  const googlePage = {
    organic: [
      { title: 'One', link: 'https://www.one.com/p?srsltid=abc&id=1', description: 'First' },
      { title: 'Two', link: 'https://www.google.com/goto?url=x', display_link: 'https://two.com › p', source: 'Two' },
    ],
  };

  test('returns flat rows, strips tracking and marks redirect links', async () => {
    fetchMock.mockResolvedValueOnce(reply(googlePage));
    const results = await run(searchWebAction, { query: 'shoes & boots', engine: 'google', country: 'DE' });
    expect(results).toEqual([
      { position: 1, title: 'One', url: 'https://www.one.com/p?id=1', description: 'First', source: 'one.com', is_direct_url: true, engine: 'google' },
      { position: 2, title: 'Two', url: 'https://www.google.com/goto?url=x', description: '', source: 'two.com', is_direct_url: false, engine: 'google' },
    ]);
    expect(fetchMock.mock.calls[0][0]).toBe('https://ub.api.brightdata.com/request');
    expect(sentBody(0)).toMatchObject({ zone: 'activepieces_serp', url: 'https://www.google.com/search?q=shoes+%26+boots&brd_json=1&gl=de' });
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer test-key' });
  });

  test('automatic falls back to Bing when Google does not answer', async () => {
    fetchMock.mockResolvedValueOnce(reply('', { headers: { 'x-brd-error': 'captcha' } })).mockResolvedValueOnce(reply({ organic: [{ title: 'B', link: 'https://b.com' }] }));
    expect(await run(searchWebAction, { query: 'x', engine: 'auto' })).toMatchObject([{ engine: 'bing', url: 'https://b.com' }]);
  });

  test('automatic does not try Bing when the key is rejected', async () => {
    fetchMock.mockResolvedValueOnce(reply('Invalid token', { status: 401 }));
    await expect(run(searchWebAction, { query: 'x', engine: 'auto' })).rejects.toThrow('rejected the API key');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('creates the default zone when it is missing, then searches', async () => {
    fetchMock
      .mockResolvedValueOnce(reply('Access denied: zone_not_found', { status: 403 }))
      .mockResolvedValueOnce(reply({ zone: {} }, { status: 201 }))
      .mockResolvedValueOnce(reply('Access denied: zone_not_found', { status: 403 }))
      .mockResolvedValueOnce(reply(googlePage));
    expect(await run(searchWebAction, { query: 'x', engine: 'google' })).toHaveLength(2);
    expect(sentBody(1)).toEqual({ zone: { name: 'activepieces_serp', type: 'unblocker' }, plan: { type: 'unblocker', serp: true } });
  });

  test('explains what to do when the key cannot create zones', async () => {
    fetchMock.mockResolvedValueOnce(reply('Access denied: zone_not_found', { status: 403 })).mockResolvedValueOnce(reply('Forbidden', { status: 403 }));
    await expect(run(searchWebAction, { query: 'x', engine: 'auto' })).rejects.toThrow('admin permissions');
  });

  test('never creates a zone the user picked', async () => {
    fetchMock.mockResolvedValueOnce(reply('Access denied: zone_not_found', { status: 403 }));
    await expect(run(searchWebAction, { query: 'x', engine: 'google', zone: 'mine' })).rejects.toThrow('"mine" does not exist');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('rejects an invalid country before calling the API', async () => {
    await expect(run(searchWebAction, { query: 'x', engine: 'google', country: 'Germany' })).rejects.toThrow('two letters');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Read Web Page', () => {
  test('returns Markdown and adds a missing scheme', async () => {
    fetchMock.mockResolvedValueOnce(reply('# Hi', { headers: { 'x-brd-status-code': '200' } }));
    expect(await run(readWebPageAction, { url: 'example.com', format: 'markdown' })).toEqual({
      url: 'https://example.com',
      format: 'markdown',
      content: '# Hi',
      screenshot_url: null,
    });
    expect(sentBody(0)).toEqual({ zone: 'activepieces_unlocker', format: 'raw', url: 'https://example.com', data_format: 'markdown' });
  });

  test('retries an empty page once', async () => {
    fetchMock.mockResolvedValueOnce(reply('')).mockResolvedValueOnce(reply('ok'));
    expect(await run(readWebPageAction, { url: 'https://example.com', format: 'markdown' })).toMatchObject({ content: 'ok' });
  });

  test.each([
    ['a missing domain', '', { 'x-brd-error-code': 'proxy_error', 'x-brd-error': 'Could not resolve host x.' }, 'does not exist'],
    ['a missing page', 'Not found', { 'x-brd-status-code': '404' }, 'was not found (HTTP 404)'],
    ['an error sent as the body', 'Blocked by policy', { 'x-brd-error': 'Blocked by policy' }, 'could not be loaded: Blocked by policy'],
  ])('fails for %s', async (_, body, headers, message) => {
    fetchMock.mockResolvedValue(reply(body, { headers }));
    await expect(run(readWebPageAction, { url: 'https://example.com/x', format: 'markdown' })).rejects.toThrow(message);
  });

  test.each(['ftp://example.com', 'https://www.google.com/goto?url=x'])('rejects %s without a request', async (url) => {
    await expect(run(readWebPageAction, { url, format: 'markdown' })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Scrapers', () => {
  test('Find Scrapers returns one row per method with an example Run Scraper accepts', async () => {
    fetchMock
      .mockResolvedValueOnce(
        reply({
          scrapers: [
            { dataset_id: 'gd_2', name: 'Amazon products global dataset', domain: 'amazon.com', collection_methods: [] },
            { dataset_id: 'gd_1', name: 'Amazon products', domain: 'amazon.com', collection_methods: [] },
            { dataset_id: 'gd_5', name: 'Adorama', domain: 'adorama.com', collection_methods: [] },
            { dataset_id: 'gd_4', name: 'Reverb Products', domain: 'reverb.com', collection_methods: [] },
            { dataset_id: 'gd_3', name: 'Zillow', domain: 'zillow.com', collection_methods: [] },
          ],
        })
      )
      .mockResolvedValueOnce(
        reply([{ id: 'gd_1', scrapers: { collect_by_url: { input_schema: [{ name: 'url', type: 'url', required: true }, { name: 'zip', type: 'text', required: false }], sample_input: [{ url: 'https://a.com' }] } } }])
      );
    const rows = await run(findScrapersAction, { query: 'https://www.amazon.com/dp/1 products', max_scrapers: 1 });
    expect(rows).toEqual([
      {
        scraper_id: 'gd_1',
        scraper_name: 'Amazon products',
        domain: 'amazon.com',
        method: 'collect_by_url',
        required_fields: 'url (url)',
        optional_fields: 'zip (text)',
        example_inputs: '{"records":[{"url":"https://a.com"}]}',
      },
    ]);
    const partial = await runScraperAction.props.scraper.options({}, { searchValue: 'ama' } as never);
    expect(partial.options.map(({ value }) => value)).toEqual(['gd_1', 'gd_2', 'gd_5']);
    const plural = await runScraperAction.props.scraper.options({}, { searchValue: 'zillows' } as never);
    expect(plural.options.map(({ value }) => value)).toEqual(['gd_3']);
    const dropdown = await runScraperAction.props.scraper.options({}, { searchValue: 'amazon products' } as never);
    expect(dropdown.options.map(({ value }) => value)).toEqual(['gd_1', 'gd_2']);
    expect(brightDataProps.toInputs({ records: [{ url: 'https://a.com' }] })).toEqual([{ url: 'https://a.com' }]);
  });

  test('Run Scraper sends clean inputs, waits, and separates failed records', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ snapshot_id: 'sd_1' }))
      .mockResolvedValueOnce(reply({ status: 'running' }, { status: 202 }))
      .mockResolvedValueOnce(reply('busy', { status: 503 }))
      .mockResolvedValueOnce(reply([{ title: 'A' }, { error: 'dead page', error_code: 'dead_page', input: { url: 'x' } }]));
    const result = await run(runScraperAction, {
      scraper: 'gd_1',
      method: 'discover_by_keyword',
      inputs: { records: [{ keyword: 'tea', zip: '', skip: '["a"]' }, {}] },
      limit_per_input: 3,
      wait_seconds: 60,
    });
    expect(result).toMatchObject({ snapshot_id: 'sd_1', status: 'ready', record_count: 1, error_count: 1, records: [{ title: 'A' }], errors: [{ error_code: 'dead_page' }] });
    expect(sentBody(0)).toEqual([{ keyword: 'tea', skip: ['a'] }]);
    expect(fetchMock.mock.calls[0][0]).toContain('dataset_id=gd_1&include_errors=true&type=discover_new&discover_by=keyword&limit_per_input=3');
  });

  test('Run Scraper returns the snapshot ID when the wait ends first', async () => {
    fetchMock.mockResolvedValueOnce(reply({ snapshot_id: 'sd_1' }));
    expect(await run(runScraperAction, { scraper: 'gd_1', method: 'collect_by_url', inputs: { records: [{ url: 'x' }] }, wait_seconds: 0 })).toMatchObject({ snapshot_id: 'sd_1', status: 'running', records: [] });
  });

  test('Run Scraper names the run when polling fails for good', async () => {
    fetchMock.mockResolvedValueOnce(reply({ snapshot_id: 'sd_1' })).mockResolvedValueOnce(reply('no', { status: 401 }));
    await expect(run(runScraperAction, { scraper: 'gd_1', method: 'collect_by_url', inputs: { records: [{ url: 'x' }] }, wait_seconds: 60 })).rejects.toThrow('sd_1');
  });

  test('Run Scraper does not start a run without inputs', async () => {
    await expect(run(runScraperAction, { scraper: 'gd_1', method: 'collect_by_url', inputs: { records: [{ url: ' ' }] } })).rejects.toThrow('at least one input');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('Get Scraper Results fails for a failed run', async () => {
    fetchMock.mockResolvedValueOnce(reply({ status: 'failed' }));
    await expect(run(getScraperResultsAction, { snapshot_id: 'sd_1' })).rejects.toThrow('sd_1 failed');
  });
});

describe('Custom API Call', () => {
  test.each(['/zone/get_active_zones', 'https://api.brightdata.com/status', 'https://ub.api.brightdata.com/request', { url: '/status' }])('sends the key to %s', (url) => {
    expect(brightDataApiCall.authHeaders({ apiKey: 'k', url })).toEqual({ Authorization: 'Bearer k' });
  });

  test.each(['https://evil.com/x', 'http://api.brightdata.com/x', 'https://api.brightdata.com.evil.com', 'https://ub.api.brightdata.com.evil.com', 'https://api.brightdata.com@evil.com', '//evil.com', { url: 'https://evil.com' }])('refuses to send the key to %s', (url) => {
    expect(() => brightDataApiCall.authHeaders({ apiKey: 'k', url })).toThrow('only sends your API key');
  });
});
