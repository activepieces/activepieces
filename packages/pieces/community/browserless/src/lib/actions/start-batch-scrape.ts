import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { browserlessAuth } from '../common/auth';
import { browserlessApi } from '../common/client';
import { browserlessBody, browserlessProps } from '../common/props';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const startBatchScrape = createAction({
    auth: browserlessAuth,
    name: 'start_batch_scrape',
    classification: 'SEARCH',
    displayName: 'Start Batch Scrape',
    description: 'Scrape a list of URLs in one asynchronous job; read results with Get Batch Scrape Results (Beta, Cloud plans).',
    propertyGroups: [
        { key: 'urls', display: 'section', label: 'URLs', icon: 'send', props: ['urls', 'ignoreInvalidURLs'] },
        { key: 'output', display: 'section', label: 'Output & Extraction', icon: 'file', props: ['formats', 'onlyMainContent', 'includeTags', 'excludeTags', 'jsonPrompt', 'jsonSchema'] },
        { key: 'delivery', display: 'section', label: 'Proxy & Webhook', icon: 'settings', props: ['proxy', 'webhookUrl', 'webhookEvents'] },
    ],
    audience: 'both',
    aiMetadata: {
        description:
            'Starts an asynchronous batch scrape job (POST /batch-scrape, Beta, Cloud plans only) for an explicit list of URLs without following links, returning a batch_ job ID right away. Poll Get Batch Scrape Results with that ID until status is completed. Use Start Crawl when you want to discover pages by following links, or Smart Scrape for a single URL. Each call starts a new billed job, so do not retry blindly.',
        idempotent: false,
    },
    props: {
        urls: Property.Array({
            displayName: 'URLs',
            description: 'List of public http:// or https:// URLs to scrape.',
            required: true,
        }),
        formats: Property.StaticMultiSelectDropdown({
            displayName: 'Formats',
            description: 'What to store for each scraped page. Empty: Markdown.',
            required: false,
            options: {
                options: [
                    { label: 'Markdown', value: 'markdown' },
                    { label: 'HTML', value: 'html' },
                    { label: 'Plain Text', value: 'rawText' },
                    { label: 'Links', value: 'links' },
                    { label: 'Screenshot', value: 'screenshot' },
                    { label: 'AI JSON Extraction', value: 'json' },
                    { label: 'AI Summary', value: 'summary' },
                ],
            },
        }),
        onlyMainContent: Property.Checkbox({
            displayName: 'Only Main Content',
            description: 'Drop navigation, footers and sidebars before storing each page.',
            required: false,
            defaultValue: false,
        }),
        includeTags: Property.Array({
            displayName: 'Include Tags',
            description: 'Optional HTML tags or CSS selectors to keep.',
            required: false,
            advanced: true,
        }),
        excludeTags: Property.Array({
            displayName: 'Exclude Tags',
            description: 'Optional HTML tags or CSS selectors to strip (e.g. nav, footer).',
            required: false,
            advanced: true,
        }),
        ignoreInvalidURLs: Property.Checkbox({
            displayName: 'Ignore Invalid URLs',
            description: 'Skip invalid URLs and run the rest (default on). Turn off to reject the whole request on any invalid URL.',
            required: false,
            defaultValue: true,
        }),
        jsonPrompt: Property.LongText({
            displayName: 'JSON Extraction Prompt',
            description: 'Optional AI prompt when "AI JSON Extraction" is selected in Formats.',
            required: false,
            advanced: true,
        }),
        jsonSchema: Property.Json({
            displayName: 'JSON Extraction Schema',
            description: 'Optional JSON Schema when "AI JSON Extraction" is selected in Formats.',
            required: false,
            advanced: true,
        }),
        proxy: browserlessProps.proxy({
            description: 'Route batch scrape requests through a Browserless proxy.',
            advanced: true,
        }),
        webhookUrl: Property.ShortText({
            displayName: 'Webhook URL',
            description: 'Optional HTTPS URL to receive batch scrape notifications.',
            placeholder: 'https://your-server.com/webhook',
            required: false,
            advanced: true,
        }),
        webhookEvents: Property.StaticMultiSelectDropdown({
            displayName: 'Webhook Events',
            description: 'Which events to send to the webhook URL.',
            required: false,
            advanced: true,
            options: {
                options: [
                    { label: 'Page Completed', value: 'page' },
                    { label: 'Job Completed', value: 'completed' },
                    { label: 'Job Failed / Cancelled', value: 'failed' },
                ],
            },
        }),
    },
    outputSchema: browserlessOutputSchemas.startBatchScrape,
    async run(context) {
        const props = context.propsValue;
        const urls = browserlessBody.textList(props.urls);
        if (urls.length === 0) {
            throw new Error('Provide at least one URL to batch scrape.');
        }

        const formats = browserlessBody.textList(props.formats);
        const includeTags = browserlessBody.textList(props.includeTags);
        const excludeTags = browserlessBody.textList(props.excludeTags);
        const jsonOptions = buildJsonOptions({ prompt: props.jsonPrompt, schema: props.jsonSchema });
        const webhook = buildWebhook({ url: props.webhookUrl, events: props.webhookEvents });

        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.POST,
            path: '/batch-scrape',
            body: {
                urls,
                ...(formats.length > 0 ? { formats } : {}),
                ...(props.onlyMainContent === true ? { onlyMainContent: true } : {}),
                ...(includeTags.length > 0 ? { includeTags } : {}),
                ...(excludeTags.length > 0 ? { excludeTags } : {}),
                ...(props.ignoreInvalidURLs === false ? { ignoreInvalidURLs: false } : {}),
                ...(jsonOptions !== undefined ? { jsonOptions } : {}),
                ...(browserlessBody.nonEmpty(props.proxy) ? { proxy: props.proxy } : {}),
                ...(webhook !== undefined ? { webhook } : {}),
            },
            timeoutMs: 60_000,
            operation: 'Start Batch Scrape',
        });

        const body = browserlessValues.record(response.body);
        return {
            batch_id: browserlessValues.stringOrNull(body['id']),
            status_url: browserlessValues.stringOrNull(body['url']),
            invalid_urls: browserlessValues.stringList(body['invalidURLs']),
        };
    },
});

function buildJsonOptions({ prompt, schema }: { prompt: unknown; schema: unknown }): Record<string, unknown> | undefined {
    const cleanPrompt = typeof prompt === 'string' && prompt.trim() !== '' ? prompt.trim() : undefined;
    let cleanSchema: Record<string, unknown> | undefined;
    if (typeof schema === 'string' && schema.trim() !== '') {
        try {
            const parsed: unknown = JSON.parse(schema);
            if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
                throw new Error('JSON Extraction Schema must be a JSON object.');
            }
            cleanSchema = parsed as Record<string, unknown>;
        } catch (error) {
            if (error instanceof Error && error.message.includes('JSON Extraction Schema')) {
                throw error;
            }
            throw new Error('JSON Extraction Schema must be a valid JSON object.');
        }
    } else if (typeof schema === 'object' && schema !== null && !Array.isArray(schema)) {
        const obj = schema as Record<string, unknown>;
        if (Object.keys(obj).length > 0) {
            cleanSchema = obj;
        }
    }
    if (cleanPrompt === undefined && cleanSchema === undefined) {
        return undefined;
    }
    return {
        ...(cleanPrompt !== undefined ? { prompt: cleanPrompt } : {}),
        ...(cleanSchema !== undefined ? { schema: cleanSchema } : {}),
    };
}

function buildWebhook({ url, events }: { url: unknown; events: unknown }): { url: string; events?: string[] } | undefined {
    if (!browserlessBody.nonEmpty(typeof url === 'string' ? url : undefined)) {
        return undefined;
    }
    const webhookUrl = browserlessBody.httpUrl({ value: url, label: 'Webhook URL' });
    if (!webhookUrl.startsWith('https://')) {
        throw new Error('Webhook URL must use https://.');
    }
    const eventList = browserlessBody.textList(events);
    return eventList.length > 0 ? { url: webhookUrl, events: eventList } : { url: webhookUrl };
}
