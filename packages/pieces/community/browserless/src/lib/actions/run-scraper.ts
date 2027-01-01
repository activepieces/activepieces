import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { browserlessAuth } from '../common/auth';
import { browserlessApi } from '../common/client';
import { browserlessBody, browserlessProps } from '../common/props';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const runScraper = createAction({
    auth: browserlessAuth,
    name: 'run_scraper',
    classification: 'READ',
    displayName: 'Run Predefined Scraper',
    description: 'Run a ready-made Browserless scraper (such as Zillow or Google Search) at a fixed unit price (Beta, Cloud plans).',
    propertyGroups: [
        { key: 'target', display: 'section', label: 'Scraper', icon: 'send', props: ['scraper', 'api', 'url', 'params'] },
        { key: 'limits', display: 'section', label: 'Output', icon: 'settings', props: ['maxCharacters'] },
    ],
    audience: 'both',
    aiMetadata: {
        description:
            'Calls POST /scrapers/{scraper}/{api} (Beta, Cloud plans only) to fetch validated JSON from a supported site without browser code at a fixed unit price. Supported scrapers include zillow (apis: search, property) and google (apis: search, goto); call List Predefined Scrapers to discover others. Pass a target url, scraper params, or both. Check ok in the response since a scraper can return HTTP 200 with ok=false.',
        idempotent: true,
    },
    props: {
        scraper: Property.ShortText({
            displayName: 'Scraper Name',
            description: 'Scraper name from List Predefined Scrapers, e.g. zillow or google.',
            placeholder: 'zillow',
            required: true,
        }),
        api: Property.ShortText({
            displayName: 'API Name',
            description: 'API name for the scraper, e.g. search or property (for zillow), or search or goto (for google).',
            placeholder: 'search',
            required: true,
        }),
        url: Property.ShortText({
            displayName: 'Target URL',
            description: 'Optional site URL (e.g. a Zillow place/property URL or Google search URL such as https://www.google.com/search?q=running+shoes).',
            required: false,
        }),
        params: Property.Json({
            displayName: 'Scraper Parameters',
            description: 'Optional key/value JSON object of scraper parameters (strings, numbers, or booleans), e.g. {"query": "Austin, TX", "tenure": "sale"} or {"js_rendering": true, "device": "mobile"}.',
            required: false,
        }),
        maxCharacters: browserlessProps.maxCharacters({ advanced: true }),
    },
    outputSchema: browserlessOutputSchemas.runScraper,
    async run(context) {
        const props = context.propsValue;
        const scraper = parseSegment({ value: props.scraper, label: 'Scraper Name' });
        const api = parseSegment({ value: props.api, label: 'API Name' });
        const url = browserlessBody.nonEmpty(props.url) ? props.url.trim() : undefined;
        const params = parseParams(props.params);
        const max = browserlessBody.maxCharacters(props.maxCharacters);

        if (url === undefined && params === undefined) {
            throw new Error('Provide at least one of Target URL or Scraper Parameters.');
        }

        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.POST,
            path: `/scrapers/${encodeURIComponent(scraper)}/${encodeURIComponent(api)}`,
            body: {
                ...(url !== undefined ? { url } : {}),
                ...(params !== undefined ? { params } : {}),
            },
            timeoutMs: 120_000,
            operation: 'Run Predefined Scraper',
        });

        const body = browserlessValues.record(response.body);
        const rawData = body['data'] ?? null;
        let truncated = false;
        let data: unknown = rawData;

        if (typeof rawData === 'object' && rawData !== null && !Array.isArray(rawData)) {
            const dataRecord = browserlessValues.record(rawData);
            if (typeof dataRecord['html'] === 'string') {
                const capped = browserlessBody.cap({ text: dataRecord['html'], max });
                if (capped.truncated) {
                    truncated = true;
                    data = { ...dataRecord, html: capped.text };
                }
            }
        }

        return {
            ok: browserlessValues.booleanOrNull(body['ok']) ?? true,
            scraper,
            api,
            data,
            error: body['error'] ?? null,
            truncated,
        };
    },
});

function parseSegment({ value, label }: { value: unknown; label: string }): string {
    const clean = typeof value === 'string' ? value.trim() : '';
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(clean)) {
        throw new Error(`${label} may contain only letters, digits, - and _.`);
    }
    return clean;
}

function parseParams(value: unknown): Record<string, unknown> | undefined {
    if (value === undefined || value === null || value === '') {
        return undefined;
    }
    if (typeof value === 'string') {
        try {
            const parsed: unknown = JSON.parse(value);
            if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
                const obj = parsed as Record<string, unknown>;
                return Object.keys(obj).length > 0 ? obj : undefined;
            }
        } catch {
            throw new Error('Scraper Parameters must be a valid JSON object.');
        }
        throw new Error('Scraper Parameters must be a JSON object.');
    }
    if (typeof value === 'object' && !Array.isArray(value)) {
        const obj = value as Record<string, unknown>;
        return Object.keys(obj).length > 0 ? obj : undefined;
    }
    throw new Error('Scraper Parameters must be a JSON object.');
}
