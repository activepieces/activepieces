import { createCustomApiCallAction, httpClient, HttpMethod, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { motionAuth } from '../auth';
import { BASE_URL } from '../common/props';

const MOTION_ORIGIN = new URL(BASE_URL).origin;

const base = createCustomApiCallAction({
  auth: motionAuth,
  baseUrl: () => BASE_URL,
  authMapping: async (auth) => ({ 'X-API-Key': auth.secret_text }),
  props: {
    url: { description: `Full URL, or a path relative to ${BASE_URL}`, placeholder: '/tasks' },
    followRedirects: { description: 'Not used: redirects are never followed, to protect your API key.' },
  },
});

export const motionCustomApiCall = createAction({
  auth: motionAuth,
  name: base.name,
  displayName: base.displayName,
  description: 'Sends any request to the Motion API. Your API key is added for you.',
  audience: 'human',
  classification: 'WRITE',
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status Code', format: 'number' },
      { key: 'body', label: 'Body' },
    ],
  },
  aiMetadata: {
    description:
      'Sends any request to the Motion API at https://api.usemotion.com with the connection API key (relative paths go to /v1, use a full URL for /beta), for endpoints the other actions do not cover. Returns status, headers and body. Can change data depending on the endpoint.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  async run({ auth, propsValue, files }) {
    try {
      const response = await httpClient.sendRequest({
        method: methodOf(propsValue.method),
        url: urlOf(propsValue.url),
        headers: { ...withoutAuthHeaders(stringRecord(propsValue.headers)), 'X-API-Key': auth.secret_text },
        queryParams: stringRecord(propsValue.queryParams),
        timeout: typeof propsValue.timeout === 'number' && propsValue.timeout > 0 ? propsValue.timeout * 1000 : 0,
        followRedirects: false,
        body: bodyOf({ body: propsValue.body, bodyType: propsValue.body_type }),
        responseType: propsValue.response_is_binary ? 'arraybuffer' : 'json',
        redactBodyInErrors: true,
      });
      const data: unknown = response.body;
      if (propsValue.response_is_binary && (Buffer.isBuffer(data) || data instanceof ArrayBuffer)) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        return {
          status: response.status,
          headers: response.headers,
          body: await files.write({ fileName: `output.${extensionOf(response.headers?.['content-type'])}`, data: buffer }),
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

function methodOf(value: unknown): HttpMethod {
  const method = Object.values(HttpMethod).find((option) => option === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function urlOf(value: unknown): string {
  const raw = typeof value === 'object' && value !== null ? Reflect.get(value, 'url') : undefined;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length === 0) {
    throw new Error('URL is required.');
  }
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : relativeUrl(text);
  const parsed = URL.canParse(absolute) ? new URL(absolute) : undefined;
  if (!parsed || parsed.origin !== MOTION_ORIGIN || parsed.username || parsed.password) {
    throw new Error(`The URL must start with ${MOTION_ORIGIN}, so your Motion API key is not sent anywhere else.`);
  }
  return parsed.toString();
}

function relativeUrl(text: string): string {
  return `${BASE_URL}/${text.replace(/^\/+/, '')}`;
}

function extensionOf(contentType: unknown): string {
  const raw = Array.isArray(contentType) ? contentType[0] : contentType;
  const type = typeof raw === 'string' ? raw.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[type] ?? 'txt';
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
  'image/avif': 'avif',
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

function stringRecord(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) => (entry === undefined || entry === null ? [] : [[key, textOf(entry)]]))
  );
}

function textOf(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(textOf).join(',');
  }
  return typeof value === 'string' ? value : JSON.stringify(value) ?? '';
}

function withoutAuthHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).filter(([key]) => !['authorization', 'x-api-key'].includes(key.toLowerCase()))
  );
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): unknown {
  if (!bodyType) {
    return body || undefined;
  }
  if (bodyType === 'none' || typeof body !== 'object' || body === null) {
    return undefined;
  }
  const data: unknown = Reflect.get(body, 'data');
  if (bodyType === 'form_data' && data !== undefined && data !== null) {
    if (!Array.isArray(data)) {
      throw new Error('Form Data must be a list of fields.');
    }
    const form = new FormData();
    for (const field of data) {
      const name: unknown = Reflect.get(field, 'fieldName');
      const textValue: unknown = Reflect.get(field, 'textFieldValue');
      const file: unknown = Reflect.get(field, 'fileFieldValue');
      if (typeof name !== 'string') {
        continue;
      }
      if (Reflect.get(field, 'fieldType') === 'file') {
        const fileData: unknown = typeof file === 'object' && file !== null ? Reflect.get(file, 'data') : undefined;
        const filename: unknown = typeof file === 'object' && file !== null ? Reflect.get(file, 'filename') : undefined;
        if (Buffer.isBuffer(fileData)) {
          form.append(name, new Blob([new Uint8Array(fileData)]), typeof filename === 'string' ? filename : 'file');
        }
      } else if (typeof textValue === 'string' && textValue.length > 0) {
        form.append(name, textValue);
      }
    }
    return form;
  }
  return data ?? undefined;
}
