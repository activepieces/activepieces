import { createCustomApiCallAction, httpClient, HttpMethod, HttpRequest, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { heygenAuth } from '../common/auth';
import { BASE_URL_V1 } from '../common/client';

const ALLOWED_HOSTS = ['api.heygen.com', 'upload.heygen.com'];
const MANAGED_HEADERS = ['x-api-key'];

const base = createCustomApiCallAction({
	auth: heygenAuth,
	baseUrl: () => BASE_URL_V1,
	props: {
		url: {
			description: `Full URL, or a path relative to ${BASE_URL_V1}. HeyGen has retired most of v1, so use full /v3 URLs.`,
			placeholder: 'https://api.heygen.com/v3/videos',
		},
		followRedirects: { description: 'Not used here: redirects are returned, so your key stays with HeyGen.' },
	},
	authMapping: async (auth) => ({
		'X-Api-Key': auth.secret_text,
	}),
});

function fullUrlOf(value: unknown): string {
	const raw = isRecord(value) && typeof value['url'] === 'string' ? value['url'].trim() : '';
	if (raw === '') {
		throw new Error('URL is required.');
	}
	const absolute = /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//');
	if (!absolute) {
		return `${BASE_URL_V1}/${raw.replace(/^\/+/, '')}`;
	}
	const parsed = safeUrl(raw);
	if (parsed === undefined || parsed.protocol !== 'https:' || !ALLOWED_HOSTS.includes(parsed.host) || parsed.username !== '' || parsed.password !== '') {
		throw new Error('The URL must be on https://api.heygen.com or https://upload.heygen.com, so your HeyGen API key is not sent anywhere else.');
	}
	return parsed.toString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeUrl(value: string): URL | undefined {
	try {
		return new URL(value);
	} catch {
		return undefined;
	}
}

function methodOf(value: unknown): HttpMethod {
	const method = Object.values(HttpMethod).find((option) => option === value);
	if (!method) {
		throw new Error('Method is required.');
	}
	return method;
}

function requestHeaders({ headers, bodyType, apiKey }: { headers: unknown; bodyType: unknown; apiKey: string }): Record<string, string> {
	const isForm = bodyType === 'form_data';
	const userEntries = Object.entries(stringMap(headers)).filter(([key]) => {
		const name = key.toLowerCase();
		return !MANAGED_HEADERS.includes(name) && !(isForm && name === 'content-type');
	});
	const hasContentType = userEntries.some(([key]) => key.toLowerCase() === 'content-type');
	return {
		...(isForm || hasContentType ? {} : { 'Content-Type': 'application/json' }),
		...Object.fromEntries(userEntries),
		'X-Api-Key': apiKey,
	};
}

function stringMap(value: unknown): Record<string, string> {
	if (!isRecord(value)) {
		return {};
	}
	const entries = Object.entries(value).flatMap(([key, item]): [string, string][] => {
		if (typeof item === 'string') {
			return [[key, item]];
		}
		if (Array.isArray(item)) {
			const parts = item.filter((part): part is string => typeof part === 'string');
			return parts.length > 0 ? [[key, parts.join(', ')]] : [];
		}
		return typeof item === 'number' || typeof item === 'boolean' ? [[key, String(item)]] : [];
	});
	return Object.fromEntries(entries);
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): HttpRequest['body'] {
	if (body === undefined || body === null) {
		return undefined;
	}
	if (!bodyType) {
		return isRecord(body) || Array.isArray(body) || typeof body === 'string' ? body : undefined;
	}
	if (bodyType === 'none' || !isRecord(body)) {
		return undefined;
	}
	const data = body['data'];
	if (bodyType !== 'form_data') {
		return isRecord(data) || Array.isArray(data) || typeof data === 'string' ? data : undefined;
	}
	const form = new FormData();
	for (const field of Array.isArray(data) ? data : []) {
		if (!isRecord(field) || typeof field['fieldName'] !== 'string') {
			continue;
		}
		const text = field['textFieldValue'];
		const file = isRecord(field['fileFieldValue']) ? field['fileFieldValue'] : {};
		if (field['fieldType'] === 'text' && typeof text === 'string' && text !== '') {
			form.append(field['fieldName'], text);
		} else if (field['fieldType'] === 'file' && Buffer.isBuffer(file['data'])) {
			form.append(field['fieldName'], new Blob([new Uint8Array(file['data'])]), typeof file['filename'] === 'string' ? file['filename'] : undefined);
		}
	}
	return form;
}

function extensionOf(headers: unknown): string {
	const raw = isRecord(headers) ? headers['content-type'] : undefined;
	const value = Array.isArray(raw) ? raw[0] : raw;
	const type = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
	return CONTENT_TYPE_EXTENSIONS[type] ?? 'txt';
}

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
	'application/json': 'json',
	'application/pdf': 'pdf',
	'application/zip': 'zip',
	'application/octet-stream': 'bin',
	'text/plain': 'txt',
	'text/html': 'html',
	'text/csv': 'csv',
	'text/calendar': 'ics',
	'image/png': 'png',
	'image/jpeg': 'jpeg',
	'image/gif': 'gif',
	'image/webp': 'webp',
	'image/svg+xml': 'svg',
	'video/mp4': 'mp4',
	'video/webm': 'webm',
	'video/quicktime': 'mov',
	'audio/mpeg': 'mp3',
	'audio/mp3': 'mp3',
	'audio/mp4': 'm4a',
	'audio/x-m4a': 'm4a',
	'audio/aac': 'aac',
	'audio/wav': 'wav',
	'audio/x-wav': 'wav',
	'audio/wave': 'wav',
	'audio/ogg': 'ogg',
	'audio/webm': 'webm',
	'text/vtt': 'vtt',
	'text/srt': 'srt',
	'application/x-subrip': 'srt',
};

export const heygenCustomApiCall = createAction({
	auth: heygenAuth,
	name: base.name,
	displayName: base.displayName,
	description: base.description,
	audience: 'human',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Send any request to the HeyGen API with this connection. Prefer full v3 URLs such as https://api.heygen.com/v3/videos; relative paths resolve to https://api.heygen.com/v1, which HeyGen has mostly retired. Full URLs are accepted only on api.heygen.com and upload.heygen.com. Returns the HTTP status, headers and body.',
		idempotent: false,
	},
	outputSchema: {
		fields: [
			{ key: 'status', label: 'Status Code', format: 'number' },
			{ key: 'body', label: 'Body' },
		],
	},
	props: base.props,
	propertyGroups: base.propertyGroups,
	async run({ auth, propsValue, files }) {
		const timeout = propsValue['timeout'];
		const binary = propsValue['response_is_binary'] === true;
		const request: HttpRequest = {
			method: methodOf(propsValue['method']),
			url: fullUrlOf(propsValue['url']),
			headers: requestHeaders({ headers: propsValue['headers'], bodyType: propsValue['body_type'], apiKey: auth.secret_text }),
			queryParams: stringMap(propsValue['queryParams']),
			timeout: typeof timeout === 'number' && timeout > 0 ? timeout * 1000 : 0,
			followRedirects: false,
			body: bodyOf({ body: propsValue['body'], bodyType: propsValue['body_type'] }),
			redactBodyInErrors: true,
		};
		if (binary) {
			request.responseType = 'arraybuffer';
		}
		try {
			const response = await httpClient.sendRequest(request);
			const data: unknown = response.body;
			if (binary && (data instanceof ArrayBuffer || Buffer.isBuffer(data))) {
				const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
				const body = await files.write({ fileName: `output.${extensionOf(response.headers)}`, data: buffer });
				return { status: response.status, headers: response.headers, body };
			}
			return { status: response.status, headers: response.headers, body: data };
		} catch (error) {
			if (propsValue['failsafe'] === true) {
				return toFailsafeOutput({ error, requestBody: request.body });
			}
			throw error;
		}
	},
});
