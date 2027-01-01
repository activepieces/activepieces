import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { browserlessAuth } from '../common/auth';
import { browserlessApi } from '../common/client';
import { browserlessFiles } from '../common/files';
import { browserlessBody, browserlessProps } from '../common/props';
import { browserlessOutputSchemas } from '../output-schemas';

export const exportPage = createAction({
    auth: browserlessAuth,
    name: 'export_page',
    classification: 'READ',
    displayName: 'Export Page',
    description: 'Fetch a URL and save the result in its detected format (HTML, PDF, image) or bundle all resources as a ZIP.',
    propertyGroups: [
        { key: 'page', display: 'section', label: 'Page', icon: 'send', props: ['url', 'includeResources'] },
        { key: 'loading', display: 'section', label: 'Page Loading', icon: 'clock', props: ['waitUntil', 'navigationTimeout', 'waitForSelector', 'waitForTimeout', 'bestAttempt'] },
        { key: 'session', display: 'section', label: 'Browser', icon: 'settings', props: ['blockAds', 'timeout'] },
    ],
    audience: 'both',
    aiMetadata: {
        description:
            'Calls POST /export to fetch a URL and store the returned file in its automatically detected format (HTML, PDF, image, etc.), or as a ZIP archive containing HTML, CSS, JavaScript, and images when Include Resources is enabled. Returns a stored file link along with file name, size, MIME type, and upstream HTTP status. Use Download File instead when you need Puppeteer clicks to trigger a browser download.',
        idempotent: false,
    },
    props: {
        url: browserlessProps.url({ required: true, description: 'The web address or file URL to export.' }),
        includeResources: Property.Checkbox({
            displayName: 'Include All Resources (ZIP)',
            description: 'Bundle HTML, CSS, JavaScript, and images from the page into a single ZIP file.',
            required: false,
            defaultValue: false,
        }),
        waitUntil: browserlessProps.waitUntil({ advanced: true }),
        navigationTimeout: browserlessProps.navigationTimeout({ advanced: true }),
        waitForSelector: browserlessProps.waitForSelector({ advanced: true }),
        waitForTimeout: browserlessProps.waitForTimeout({ advanced: true }),
        bestAttempt: browserlessProps.bestAttempt({ advanced: true }),
        blockAds: browserlessProps.blockAds({ advanced: true }),
        timeout: browserlessProps.sessionTimeout({ advanced: true }),
    },
    outputSchema: browserlessOutputSchemas.exportPage,
    async run(context) {
        const props = context.propsValue;
        const url = browserlessBody.httpUrl({ value: props.url, label: 'URL' });
        const includeResources = props.includeResources === true;
        const timeout = browserlessBody.optionalNumber({ value: props.timeout, label: 'Timeout', min: 1000, max: 540_000 });

        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.POST,
            path: '/export',
            body: {
                url,
                ...(includeResources ? { includeResources: true } : {}),
                ...browserlessBody.pageOptions({
                    waitUntil: props.waitUntil,
                    navigationTimeout: props.navigationTimeout,
                    waitForSelector: props.waitForSelector,
                    waitForTimeout: props.waitForTimeout,
                    bestAttempt: props.bestAttempt,
                }),
            },
            query: {
                ...(props.blockAds === true ? { blockAds: true } : {}),
                timeout,
            },
            responseType: 'arraybuffer',
            timeoutMs: timeout === undefined ? undefined : timeout + 30_000,
            operation: 'Export Page',
        });

        const data = browserlessApi.toBuffer(response.body);
        const rawContentType = browserlessApi.headerValue({ headers: response.headers, name: 'content-type' })
            ?? (includeResources ? 'application/zip' : 'application/octet-stream');
        const mimeType = rawContentType.split(';')[0].trim().toLowerCase();
        const contentDisposition = browserlessApi.headerValue({ headers: response.headers, name: 'content-disposition' });
        const fileName = browserlessFiles.resolveFileName({
            contentDisposition,
            contentType: mimeType,
            fallbackStem: includeResources ? 'export-bundle' : 'export',
        });

        const file = await context.files.write({ fileName, data });
        const site = browserlessApi.siteResponse(response.headers);
        return {
            file,
            file_name: fileName,
            size_bytes: data.length,
            mime_type: mimeType,
            source: url,
            site_status_code: site.site_status_code,
            final_url: site.final_url,
        };
    },
});
