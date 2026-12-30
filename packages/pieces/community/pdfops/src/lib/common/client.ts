import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import type { ApFile } from '@activepieces/pieces-framework';

export const BASE_URL = 'https://pdfops.dev';
export const CLIENT_TAG = 'activepieces';
// The API refuses a multipart request over 4.5 MB (the hosting platform limit).
const MAX_UPLOAD_BYTES = 4_500_000;
// One uploaded file may be at most 4 MB.
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 120_000;

const HINTS: Record<number, string> = {
	401: 'The API key was rejected. Copy a key from https://pdfops.dev/pricing and reconnect.',
	413: 'The upload is over 4.5 MB per request. Use the PDF URL input instead (up to 25 MB with an API key).',
	429: 'The monthly quota or the rate limit was reached. See plans and limits at https://pdfops.dev/pricing.',
};

export function pdfopsHeaders(apiKey: string): Record<string, string> {
	return { 'X-API-Key': apiKey.trim(), 'X-Pdfops-Client': CLIENT_TAG, Accept: '*/*' };
}

export class PdfopsError extends Error {
	constructor(message: string, readonly status?: number) {
		super(message);
	}
}

export function describeError(error: unknown): PdfopsError {
	if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
		return new PdfopsError('PDFops did not answer within 120 seconds.');
	}
	const response = typeof error === 'object' && error !== null && 'response' in error ? readRecord(error.response) : undefined;
	if (response === undefined || typeof response['status'] !== 'number') {
		return new PdfopsError(`Could not reach PDFops: ${error instanceof Error ? error.message : String(error)}`);
	}
	const status = response['status'];
	const body = parseBody(response['body']);
	const code = typeof body['error'] === 'string' ? body['error'] : undefined;
	const details = typeof body['details'] === 'string' ? body['details'] : undefined;
	const text = details ?? code ?? 'the request failed';
	// A link PDFops could not download answers 502, but the fix is in the step input, so report it as a rejected request.
	const linkFailed = code === 'source_fetch_failed';
	const prefix = linkFailed ? 'PDFops error (source_fetch_failed)' : `PDFops error (HTTP ${status}${code === undefined ? '' : `, ${code}`})`;
	const parts = [`${prefix}: ${text}`];
	const hint = code === 'no_text_layer' ? 'In a flow, read a scanned page with Extract Text and OCR turned on.' : HINTS[status];
	if (hint !== undefined && !(status === 401 && text.includes('pdfops.dev/pricing'))) {
		parts.push(hint);
	}
	return new PdfopsError(parts.map((part) => (/[.!?"]$/.test(part.trim()) ? part.trim() : `${part.trim()}.`)).join(' '), linkFailed ? 400 : status);
}

export async function request({
	apiKey,
	method,
	path,
	body,
}: {
	apiKey: string;
	method: HttpMethod;
	path: string;
	body?: FormData | Record<string, unknown>;
}): Promise<{ data: Buffer }> {
	const headers = pdfopsHeaders(apiKey);
	if (body !== undefined && !(body instanceof FormData)) {
		headers['Content-Type'] = 'application/json';
	}
	try {
		const response = await httpClient.sendRequest<Buffer>({
			method,
			url: `${BASE_URL}${path}`,
			headers,
			body,
			responseType: 'arraybuffer',
			timeout: TIMEOUT_MS,
			redactBodyInErrors: true,
		});
		return { data: response.body };
	} catch (error) {
		throw describeError(error);
	}
}

export async function requestJson(params: Parameters<typeof request>[0]): Promise<Record<string, unknown>> {
	const { data } = await request(params);
	try {
		return readRecord(JSON.parse(data.toString()));
	} catch {
		throw new PdfopsError('PDFops returned an unreadable response.');
	}
}

export function pdfBlob(file: ApFile): Blob {
	return new Blob([new Uint8Array(file.data)], { type: 'application/pdf' });
}

export function assertUploadSize(files: ApFile[]): void {
	const tooBig = files.find((file) => file.data.byteLength > MAX_FILE_BYTES);
	if (tooBig !== undefined) {
		throw new Error(`${tooBig.filename} is over the 4 MB per file limit. Use the PDF URL input instead (up to 25 MB with an API key).`);
	}
	const total = files.reduce((sum, file) => sum + file.data.byteLength, 0);
	if (total > MAX_UPLOAD_BYTES) {
		throw new Error(`The uploaded files total ${total} bytes, over the 4.5 MB per request limit (4 MB per file). Use the PDF URL input instead (up to 25 MB with an API key).`);
	}
}

export function assertHttpsUrl(url: string, label: string): string {
	const trimmed = url.trim();
	if (!/^https:\/\/\S+$/i.test(trimmed)) {
		throw new Error(`${label} must be a public HTTPS link.`);
	}
	return trimmed;
}

export function isFileLike(value: unknown): value is ApFile {
	return typeof value === 'object' && value !== null && 'data' in value && Buffer.isBuffer(value.data) && 'filename' in value && typeof value.filename === 'string';
}

export function readRecord(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
}

function parseBody(body: unknown): Record<string, unknown> {
	if (Buffer.isBuffer(body) || typeof body === 'string') {
		try {
			return readRecord(JSON.parse(body.toString()));
		} catch {
			return {};
		}
	}
	return readRecord(body);
}
