import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { browserlessAuth } from '../common/auth';
import { browserlessApi } from '../common/client';
import { browserlessFiles } from '../common/files';
import { browserlessBody, browserlessProps } from '../common/props';
import { browserlessOutputSchemas } from '../output-schemas';

export const downloadFile = createAction({
    auth: browserlessAuth,
    name: 'download_file',
    classification: 'WRITE',
    displayName: 'Download File',
    description: 'Run Puppeteer code to trigger a browser download and save the downloaded file.',
    audience: 'both',
    aiMetadata: {
        description:
            'Calls POST /download to execute caller-supplied Puppeteer ESM code (default export receiving { page, context }) in a Browserless browser and store whatever file Chrome downloads (such as a CSV export or PDF). Use when a site only provides data via a download button; use Export Page for direct URL downloads without scripting. The script can click and submit forms on live sites, so do not retry blindly.',
        idempotent: false,
    },
    props: {
        instructions: Property.MarkDown({
            value: 'Write an ES module whose default export is an async function that triggers a browser download. It receives `{ page, context }`, for example:\n\n```js\nexport default async ({ page, context }) => {\n  await page.goto(context.url, { waitUntil: "networkidle2" });\n  await page.click(\'a[href*=".csv"]\');\n  await new Promise((r) => setTimeout(r, 5000));\n};\n```',
        }),
        code: Property.LongText({
            displayName: 'Code',
            description: 'Puppeteer ESM function that triggers the download.',
            required: true,
        }),
        context: Property.Object({
            displayName: 'Context',
            description: 'Optional key/value pairs passed to your function as context.',
            required: false,
        }),
        fileName: Property.ShortText({
            displayName: 'File Name',
            description: 'Optional file name override. Empty: uses the Content-Disposition header or detected MIME type.',
            placeholder: 'report.csv',
            required: false,
            advanced: true,
        }),
        blockAds: browserlessProps.blockAds({ advanced: true }),
        timeout: browserlessProps.sessionTimeout({ advanced: true }),
    },
    outputSchema: browserlessOutputSchemas.downloadFile,
    async run(context) {
        const props = context.propsValue;
        if (!browserlessBody.nonEmpty(props.code)) {
            throw new Error('Enter the Puppeteer code to run.');
        }
        const timeout = browserlessBody.optionalNumber({ value: props.timeout, label: 'Timeout', min: 1000, max: 540_000 });

        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.POST,
            path: '/download',
            body: {
                code: props.code,
                ...(props.context && Object.keys(props.context).length > 0 ? { context: props.context } : {}),
            },
            query: {
                ...(props.blockAds === true ? { blockAds: true } : {}),
                timeout,
            },
            responseType: 'arraybuffer',
            timeoutMs: timeout === undefined ? undefined : timeout + 30_000,
            operation: 'Download File',
        });

        const data = browserlessApi.toBuffer(response.body);
        const rawContentType = browserlessApi.headerValue({ headers: response.headers, name: 'content-type' }) ?? 'application/octet-stream';
        const mimeType = rawContentType.split(';')[0].trim().toLowerCase();
        const contentDisposition = browserlessApi.headerValue({ headers: response.headers, name: 'content-disposition' });
        const fileName = browserlessFiles.resolveFileName({
            override: props.fileName,
            contentDisposition,
            contentType: mimeType,
            fallbackStem: 'download',
        });

        const file = await context.files.write({ fileName, data });
        return {
            file,
            file_name: fileName,
            size_bytes: data.length,
            mime_type: mimeType,
        };
    },
});
