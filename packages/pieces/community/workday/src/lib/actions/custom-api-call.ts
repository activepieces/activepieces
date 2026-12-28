import {
	HttpMethod,
	createCustomApiCallAction,
	httpClient,
	toFailsafeOutput,
} from '@activepieces/pieces-common';
import { createAction, isEmpty } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayClient } from '../common/client';

const base = createCustomApiCallAction({
	auth: workdayAuth,
	baseUrl: (auth) => {
		if (!auth) {
			throw new Error('Connect Workday first.');
		}
		return workdayClient.baseUrl({ auth });
	},
	props: {
		url: {
			description: 'Full URL on your Workday host, or a path under /ccx/api/v1/<tenant>.',
			placeholder: '/workers',
		},
	},
});

export const workdayCustomApiCall = createAction({
	auth: workdayAuth,
	name: base.name,
	displayName: base.displayName,
	description: base.description,
	audience: 'human',
	classification: 'WRITE',
	props: base.props,
	propertyGroups: base.propertyGroups,
	outputSchema: {
		fields: [
			{ key: 'status', label: 'Status Code', format: 'number' },
			{
				key: 'body',
				label: 'Response Body',
				description: 'The parsed JSON response, or a file when Response is Binary is on.',
			},
		],
	},
	async run({ auth, propsValue, files }) {
		if (!workdayClient.apiHost({ auth })) {
			throw new Error('The Workday connection has no API Host.');
		}
		const url = urlOf({
			text: rawUrlOf({ value: propsValue.url }),
			baseUrl: workdayClient.baseUrl({ auth }),
		});
		const request = {
			method: methodOf({ value: propsValue.method }),
			url,
			headers: {
				...stringRecord({ value: propsValue.headers, listSeparator: ', ' }),
				Authorization: `Bearer ${workdayClient.bearerToken({ auth })}`,
			},
			queryParams: stringRecord({ value: propsValue.queryParams, listSeparator: ',' }),
			timeout: propsValue.timeout ? propsValue.timeout * 1000 : 0,
			followRedirects: propsValue.followRedirects,
			body: bodyOf({ body: propsValue.body, bodyType: propsValue.body_type }),
			responseType: propsValue.response_is_binary ? ('arraybuffer' as const) : ('json' as const),
			redactBodyInErrors: true,
		};
		try {
			const response = await httpClient.sendRequest(request);
			const data: unknown = response.body;
			if (propsValue.response_is_binary && (Buffer.isBuffer(data) || data instanceof ArrayBuffer)) {
				const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
				const fileName = `output.${extensionOf({ headers: response.headers })}`;
				return {
					status: response.status,
					headers: response.headers,
					body: await files.write({ fileName, data: buffer }),
				};
			}
			return { status: response.status, headers: response.headers, body: data };
		} catch (error) {
			if (propsValue.failsafe) {
				return toFailsafeOutput({ error, requestBody: '[redacted]' });
			}
			throw error;
		}
	},
});

function methodOf({ value }: { value: unknown }): HttpMethod {
	const method = Object.values(HttpMethod).find((option) => option === value);
	if (!method) {
		throw new Error('Method is required.');
	}
	return method;
}

function rawUrlOf({ value }: { value: unknown }): string {
	const raw = typeof value === 'object' && value !== null ? Reflect.get(value, 'url') : undefined;
	const text = typeof raw === 'string' ? raw.trim() : '';
	if (text.length === 0) {
		throw new Error('URL is required.');
	}
	return text;
}

function urlOf({ text, baseUrl }: { text: string; baseUrl: string }): string {
	const segments = text.replace(/[\t\r\n]/g, '').split(/[/\\?#]/);
	if (segments.some((segment) => segment.replace(/%2e/gi, '.') === '..')) {
		throw new Error('The URL must not contain ".." segments.');
	}
	if (!/^[a-z][a-z0-9+.-]*:/i.test(text) && !text.startsWith('//')) {
		return `${baseUrl.replace(/\/+$/, '')}/${text.replace(/^\/+/, '')}`;
	}
	const origin = new URL(baseUrl).origin;
	const parsed = new URL(text, baseUrl);
	if (parsed.origin !== origin || parsed.username || parsed.password) {
		throw new Error(
			`The URL must be on ${origin}, because Custom API Call only sends your Workday token to that host.`,
		);
	}
	return parsed.toString();
}

function extensionOf({ headers }: { headers: unknown }): string {
	const raw =
		typeof headers === 'object' && headers !== null
			? Reflect.get(headers, 'content-type')
			: undefined;
	const value = Array.isArray(raw) ? raw[0] : raw;
	const contentType = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
	return CONTENT_TYPE_EXTENSIONS[contentType] ?? 'txt';
}

function stringRecord({
	value,
	listSeparator,
}: {
	value: unknown;
	listSeparator: string;
}): Record<string, string> {
	if (typeof value !== 'object' || value === null) {
		return {};
	}
	return Object.fromEntries(
		Object.entries(value).flatMap(([key, entry]) =>
			entry === undefined || entry === null
				? []
				: [
						[
							key,
							Array.isArray(entry)
								? entry.map((item) => stringOf({ value: item })).join(listSeparator)
								: stringOf({ value: entry }),
						],
				  ],
		),
	);
}

function stringOf({ value }: { value: unknown }): string {
	if (value === undefined || value === null) {
		return '';
	}
	return typeof value === 'string' ? value : JSON.stringify(value);
}

function contentTypeOf({ fileName }: { fileName: string }): string {
	const dot = fileName.lastIndexOf('.');
	const suffix = dot === -1 ? '' : fileName.slice(dot + 1).toLowerCase();
	const extension = suffix === 'jpg' ? 'jpeg' : suffix;
	return (
		Object.keys(CONTENT_TYPE_EXTENSIONS).find(
			(contentType) => CONTENT_TYPE_EXTENSIONS[contentType] === extension,
		) ?? 'application/octet-stream'
	);
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): unknown {
	if (!body) {
		return undefined;
	}
	if (!bodyType) {
		return body;
	}
	if (bodyType === 'none' || typeof body !== 'object') {
		return undefined;
	}
	const data: unknown = Reflect.get(body, 'data');
	return bodyType === 'form_data' ? formDataOf({ fields: data }) : data;
}

function formDataOf({ fields }: { fields: unknown }): FormData {
	const form = new FormData();
	if (!Array.isArray(fields)) {
		return form;
	}
	for (const field of fields) {
		const name = String(Reflect.get(field, 'fieldName'));
		const type: unknown = Reflect.get(field, 'fieldType');
		const text: unknown = Reflect.get(field, 'textFieldValue');
		const file: unknown = Reflect.get(field, 'fileFieldValue');
		if (type === 'text' && !isEmpty(text)) {
			form.append(name, typeof text === 'object' ? JSON.stringify(text) : String(text));
		}
		if (type === 'file' && typeof file === 'object' && file !== null) {
			const data: unknown = Reflect.get(file, 'data');
			const filename: unknown = Reflect.get(file, 'filename');
			if (Buffer.isBuffer(data)) {
				const fileName = typeof filename === 'string' ? filename : 'file';
				form.append(
					name,
					new Blob([new Uint8Array(data)], { type: contentTypeOf({ fileName }) }),
					fileName,
				);
			}
		}
	}
	return form;
}

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
	'application/json': 'json',
	'application/pdf': 'pdf',
	'application/xml': 'xml',
	'text/xml': 'xml',
	'application/zip': 'zip',
	'application/gzip': 'gz',
	'application/x-tar': 'tar',
	'application/octet-stream': 'bin',
	'application/msword': 'doc',
	'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
	'application/vnd.ms-excel': 'xls',
	'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
	'application/vnd.ms-powerpoint': 'ppt',
	'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
	'application/rtf': 'rtf',
	'application/javascript': 'js',
	'application/x-www-form-urlencoded': 'bin',
	'text/plain': 'txt',
	'text/html': 'html',
	'text/css': 'css',
	'text/csv': 'csv',
	'text/calendar': 'ics',
	'text/markdown': 'md',
	'image/png': 'png',
	'image/jpeg': 'jpeg',
	'image/jpg': 'jpg',
	'image/gif': 'gif',
	'image/webp': 'webp',
	'image/svg+xml': 'svg',
	'image/bmp': 'bmp',
	'image/tiff': 'tiff',
	'image/x-icon': 'ico',
	'image/vnd.microsoft.icon': 'ico',
	'image/heic': 'heic',
	'audio/mpeg': 'mp3',
	'audio/mp4': 'm4a',
	'audio/wav': 'wav',
	'audio/x-wav': 'wav',
	'audio/ogg': 'ogg',
	'audio/webm': 'weba',
	'video/mp4': 'mp4',
	'video/mpeg': 'mpeg',
	'video/webm': 'webm',
	'video/quicktime': 'mov',
	'video/x-msvideo': 'avi',
	'font/woff': 'woff',
	'font/woff2': 'woff2',
	'font/ttf': 'ttf',
	'font/otf': 'otf',
};
