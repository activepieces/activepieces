import { afterEach, describe, expect, test, vi } from 'vitest';
import { browserless } from '../src';
import { missingSchemaPaths, replies, runAction, stubFetch, TOKEN } from './helpers';

const actions = browserless.actions();

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('Agent Run actions', () => {
    test('start_agent_run posts to /agent/run with task, options, and webhook', async () => {
        const seen = stubFetch(replies([{ body: { id: 'run_abc123', status: 'pending' } }]));
        const { output } = await runAction({
            action: actions['start_agent_run'],
            propsValue: {
                query: 'Find the current price of the Pro plan.',
                startUrl: 'https://www.browserless.io/pricing',
                allowedDomains: ['browserless.io'],
                maxSteps: 15,
                formats: ['markdown', 'screenshot'],
                onHumanNeeded: 'pause',
                proxy: 'residential',
                proxyCountry: 'us',
                stealth: true,
                solveCaptchas: true,
                replay: true,
                timeout: 120000,
                webhookUrl: 'https://hooks.example.com/agent',
                webhookEvents: ['succeeded', 'needs_human'],
            },
        });
        expect(seen[0].method).toBe('POST');
        expect(seen[0].path).toBe('/agent/run');
        expect(seen[0].query.get('token')).toBe(TOKEN);
        expect(seen[0].body).toEqual({
            query: 'Find the current price of the Pro plan.',
            startUrl: 'https://www.browserless.io/pricing',
            allowedDomains: ['browserless.io'],
            maxSteps: 15,
            formats: ['markdown', 'screenshot'],
            onHumanNeeded: 'pause',
            proxy: 'residential',
            proxyCountry: 'US',
            stealth: true,
            solveCaptchas: true,
            replay: true,
            timeout: 120000,
            webhook: { url: 'https://hooks.example.com/agent', events: ['succeeded', 'needs_human'] },
        });
        expect(output).toEqual({ run_id: 'run_abc123', status: 'pending' });
        expect(missingSchemaPaths({ output, fields: actions['start_agent_run'].outputSchema!.fields })).toEqual([]);
    });

    test('get_agent_run fetches /agent/run/{id} and saves screenshot file', async () => {
        const pngBase64 = Buffer.from([137, 80, 78, 71]).toString('base64');
        const seen = stubFetch(
            replies([
                {
                    body: {
                        id: 'run_abc123',
                        status: 'succeeded',
                        data: { answer: '$99/mo' },
                        error: null,
                        steps: ['Opened pricing page'],
                        actions: [{ seq: 1, tool: 'navigate', status: 'ok' }],
                        markdown: '# Pricing',
                        html: '<h1>Pricing</h1>',
                        links: ['https://www.browserless.io/pricing'],
                        screenshot: pngBase64,
                        turns: [{ turnId: 'turn_1', status: 'succeeded', units: 4 }],
                        created_at: '2026-12-18T12:00:00Z',
                        completed_at: '2026-12-18T12:01:00Z',
                        expires_at: '2026-12-25T12:01:00Z',
                    },
                },
            ]),
        );
        const { output, written } = await runAction({
            action: actions['get_agent_run'],
            propsValue: { runId: 'run_abc123' },
        });
        expect(seen[0].method).toBe('GET');
        expect(seen[0].path).toBe('/agent/run/run_abc123');
        expect(written).toHaveLength(1);
        expect(written[0].fileName).toBe('agent-run-run_abc123.png');
        expect((output as Record<string, unknown>)['screenshot_file']).toBe('https://files.example/agent-run-run_abc123.png');
        expect(missingSchemaPaths({ output, fields: actions['get_agent_run'].outputSchema!.fields })).toEqual([]);
    });

    test('list_agent_runs queries /agent/run with filters', async () => {
        const seen = stubFetch(
            replies([
                {
                    body: {
                        runs: [{ id: 'run_1', status: 'succeeded', created_at: '2026-12-18T12:00:00Z', completed_at: '2026-12-18T12:01:00Z', expires_at: '2026-12-25T12:01:00Z' }],
                        nextCursor: 'cur_next',
                    },
                },
            ]),
        );
        const { output } = await runAction({
            action: actions['list_agent_runs'],
            propsValue: { status: 'succeeded', limit: 10 },
        });
        expect(seen[0].method).toBe('GET');
        expect(seen[0].path).toBe('/agent/run');
        expect(seen[0].query.get('status')).toBe('succeeded');
        expect(seen[0].query.get('limit')).toBe('10');
        expect(output).toMatchObject({ count: 1, has_more: true, next_cursor: 'cur_next' });
        expect(missingSchemaPaths({ output, fields: actions['list_agent_runs'].outputSchema!.fields })).toEqual([]);
    });

    test('cancel_agent_run handles 200 and 409 conflict cleanly', async () => {
        const seen = stubFetch(
            replies([
                { body: { status: 'stopped' } },
                { status: 409, body: { status: 'succeeded', message: 'Already completed' } },
            ]),
        );
        const first = await runAction({ action: actions['cancel_agent_run'], propsValue: { runId: 'run_1' } });
        expect(seen[0].method).toBe('DELETE');
        expect(seen[0].path).toBe('/agent/run/run_1');
        expect(first.output).toMatchObject({ run_id: 'run_1', cancelled: true, status: 'stopped' });
        expect(missingSchemaPaths({ output: first.output, fields: actions['cancel_agent_run'].outputSchema!.fields })).toEqual([]);

        const second = await runAction({ action: actions['cancel_agent_run'], propsValue: { runId: 'run_2' } });
        expect(second.output).toMatchObject({ run_id: 'run_2', cancelled: false, deleted: false, status: 'succeeded' });
    });
});

describe('Batch Scrape actions', () => {
    test('start_batch_scrape sends top-level scrape options to /batch-scrape', async () => {
        const seen = stubFetch(
            replies([
                {
                    body: {
                        id: 'batch_xyz',
                        url: 'https://production-sfo.browserless.io/batch-scrape/batch_xyz',
                        invalidURLs: ['not-a-url'],
                    },
                },
            ]),
        );
        const { output } = await runAction({
            action: actions['start_batch_scrape'],
            propsValue: {
                urls: ['https://example.com', 'not-a-url'],
                formats: ['markdown', 'json'],
                onlyMainContent: true,
                excludeTags: ['nav', 'footer'],
                jsonPrompt: 'Extract title',
                proxy: 'datacenter',
            },
        });
        expect(seen[0].method).toBe('POST');
        expect(seen[0].path).toBe('/batch-scrape');
        expect(seen[0].body).toEqual({
            urls: ['https://example.com', 'not-a-url'],
            formats: ['markdown', 'json'],
            onlyMainContent: true,
            excludeTags: ['nav', 'footer'],
            jsonOptions: { prompt: 'Extract title' },
            proxy: 'datacenter',
        });
        expect(output).toEqual({
            batch_id: 'batch_xyz',
            status_url: 'https://production-sfo.browserless.io/batch-scrape/batch_xyz',
            invalid_urls: ['not-a-url'],
        });
        expect(missingSchemaPaths({ output, fields: actions['start_batch_scrape'].outputSchema!.fields })).toEqual([]);
    });

    test('get_batch_scrape polls /batch-scrape/{id} and parses next_skip', async () => {
        const seen = stubFetch(
            replies([
                {
                    body: {
                        status: 'in-progress',
                        total: 10,
                        completed: 5,
                        failed: 0,
                        expiresAt: '2026-12-19T12:00:00Z',
                        next: 'https://production-sfo.browserless.io/batch-scrape/batch_xyz?skip=5',
                        data: [
                            {
                                status: 'completed',
                                metadata: { sourceURL: 'https://example.com', title: 'Example', statusCode: 200 },
                                contentUrl: 'https://storage.example/page1.json',
                            },
                        ],
                    },
                },
            ]),
        );
        const { output } = await runAction({
            action: actions['get_batch_scrape'],
            propsValue: { batchId: 'batch_xyz', skip: 0 },
        });
        expect(seen[0].method).toBe('GET');
        expect(seen[0].path).toBe('/batch-scrape/batch_xyz');
        expect(seen[0].query.get('skip')).toBe('0');
        expect(output).toMatchObject({ batch_id: 'batch_xyz', has_more: true, next_skip: 5, page_count: 1 });
        expect(missingSchemaPaths({ output, fields: actions['get_batch_scrape'].outputSchema!.fields })).toEqual([]);
    });

    test('cancel_batch_scrape sends DELETE /batch-scrape/{id}', async () => {
        const seen = stubFetch(replies([{ body: { status: 'cancelled' } }]));
        const { output } = await runAction({
            action: actions['cancel_batch_scrape'],
            propsValue: { batchId: 'batch_xyz' },
        });
        expect(seen[0].method).toBe('DELETE');
        expect(seen[0].path).toBe('/batch-scrape/batch_xyz');
        expect(output).toEqual({ batch_id: 'batch_xyz', cancelled: true, status: 'cancelled', message: null });
        expect(missingSchemaPaths({ output, fields: actions['cancel_batch_scrape'].outputSchema!.fields })).toEqual([]);
    });
});

describe('Predefined Scrapers actions', () => {
    test('list_scrapers fetches GET /scrapers', async () => {
        const seen = stubFetch(
            replies([
                {
                    body: {
                        version: '1.4.1',
                        scrapers: [{ name: 'zillow', apis: ['search', 'property'] }],
                    },
                },
            ]),
        );
        const { output } = await runAction({ action: actions['list_scrapers'], propsValue: {} });
        expect(seen[0].method).toBe('GET');
        expect(seen[0].path).toBe('/scrapers');
        expect(output).toEqual({ version: '1.4.1', count: 1, scrapers: [{ name: 'zillow', apis: ['search', 'property'] }] });
        expect(missingSchemaPaths({ output, fields: actions['list_scrapers'].outputSchema!.fields })).toEqual([]);
    });

    test('run_scraper posts to /scrapers/{scraper}/{api}', async () => {
        const seen = stubFetch(
            replies([
                {
                    body: {
                        ok: true,
                        data: { totalUnits: 42, results: [] },
                        error: null,
                    },
                },
            ]),
        );
        const { output } = await runAction({
            action: actions['run_scraper'],
            propsValue: {
                scraper: 'zillow',
                api: 'search',
                params: { query: 'Austin, TX', tenure: 'sale' },
            },
        });
        expect(seen[0].method).toBe('POST');
        expect(seen[0].path).toBe('/scrapers/zillow/search');
        expect(seen[0].body).toEqual({ params: { query: 'Austin, TX', tenure: 'sale' } });
        expect(output).toEqual({
            ok: true,
            scraper: 'zillow',
            api: 'search',
            data: { totalUnits: 42, results: [] },
            error: null,
            truncated: false,
        });
        expect(missingSchemaPaths({ output, fields: actions['run_scraper'].outputSchema!.fields })).toEqual([]);
    });
});

describe('Export & Download actions', () => {
    test('export_page saves binary output with Content-Disposition filename', async () => {
        const pdfBytes = Buffer.from('%PDF-1.4 test');
        const seen = stubFetch(
            replies([
                {
                    binary: pdfBytes,
                    headers: {
                        'content-type': 'application/pdf',
                        'content-disposition': 'attachment; filename="dummy.pdf"',
                        'x-response-code': '200',
                        'x-response-url': 'https://example.com/dummy.pdf',
                    },
                },
            ]),
        );
        const { output, written } = await runAction({
            action: actions['export_page'],
            propsValue: { url: 'https://example.com/dummy.pdf', includeResources: false },
        });
        expect(seen[0].method).toBe('POST');
        expect(seen[0].path).toBe('/export');
        expect(written).toHaveLength(1);
        expect(written[0].fileName).toBe('dummy.pdf');
        expect(written[0].data.equals(pdfBytes)).toBe(true);
        expect(output).toEqual({
            file: 'https://files.example/dummy.pdf',
            file_name: 'dummy.pdf',
            size_bytes: pdfBytes.length,
            mime_type: 'application/pdf',
            source: 'https://example.com/dummy.pdf',
            site_status_code: 200,
            final_url: 'https://example.com/dummy.pdf',
        });
        expect(missingSchemaPaths({ output, fields: actions['export_page'].outputSchema!.fields })).toEqual([]);
    });

    test('download_file posts code + context to /download and stores file', async () => {
        const csvBytes = Buffer.from('a,b\n1,2\n');
        const seen = stubFetch(
            replies([
                {
                    binary: csvBytes,
                    headers: {
                        'content-type': 'text/csv; charset=utf-8',
                        'content-disposition': 'attachment; filename="sample.csv"',
                    },
                },
            ]),
        );
        const { output, written } = await runAction({
            action: actions['download_file'],
            propsValue: {
                code: 'export default async ({ page, context }) => { await page.goto(context.url); };',
                context: { url: 'https://filesamples.com/formats/csv' },
            },
        });
        expect(seen[0].method).toBe('POST');
        expect(seen[0].path).toBe('/download');
        expect(seen[0].body).toEqual({
            code: 'export default async ({ page, context }) => { await page.goto(context.url); };',
            context: { url: 'https://filesamples.com/formats/csv' },
        });
        expect(written).toHaveLength(1);
        expect(written[0].fileName).toBe('sample.csv');
        expect(output).toEqual({
            file: 'https://files.example/sample.csv',
            file_name: 'sample.csv',
            size_bytes: csvBytes.length,
            mime_type: 'text/csv',
        });
        expect(missingSchemaPaths({ output, fields: actions['download_file'].outputSchema!.fields })).toEqual([]);
    });
});
