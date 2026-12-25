import { createCustomApiCallAction, HttpError, HttpMethod, HttpRequest, httpClient, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';

const base = createCustomApiCallAction({
  auth: freshsalesAuth,
  baseUrl: (auth) => (auth ? freshsalesClient.getBaseUrl(auth.username) : ''),
  authMapping: async (auth) => authHeaders(auth.password),
  props: {
    url: {
      description: 'Full URL, or a path after <alias>.myfreshworks.com/crm/sales/api',
      placeholder: '/contacts/16000123456',
    },
  },
});

export const freshsalesCustomApiCall = createAction({
  auth: freshsalesAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  props: base.props,
  propertyGroups: base.propertyGroups,
  classification: 'WRITE',
  audience: 'human',
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status Code', format: 'number' },
      { key: 'body', label: 'Body' },
    ],
  },
  async run({ auth, propsValue, files }) {
    const method = methodOf(propsValue['method']);
    const url = freshsalesUrlOf({ url: urlOf(propsValue['url']), alias: auth.username });
    const timeout = propsValue['timeout'];
    const followRedirects: unknown = propsValue['followRedirects'];
    const request: HttpRequest = {
      method,
      url,
      headers: requestHeaders({ apiKey: auth.password, userHeaders: stringMap(propsValue['headers']) }),
      queryParams: stringMap(propsValue['queryParams']),
      timeout: typeof timeout === 'number' && timeout > 0 ? timeout * 1000 : 0,
      followRedirects: typeof followRedirects === 'boolean' ? followRedirects : undefined,
      redactBodyInErrors: true,
      body: bodyOf({ body: propsValue['body'], bodyType: propsValue['body_type'] }),
    };
    const binary = propsValue['response_is_binary'] === true;
    if (binary) {
      request.responseType = 'arraybuffer';
    }
    try {
      const response = await httpClient.sendRequest(request);
      const data: unknown = response.body;
      if (binary && (data instanceof ArrayBuffer || Buffer.isBuffer(data))) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        return { status: response.status, headers: response.headers, body: await files.write({ fileName: `output.${extensionOf(response.headers)}`, data: buffer }) };
      }
      return { status: response.status, headers: response.headers, body: data };
    } catch (error) {
      if (propsValue['failsafe'] === true) {
        if (error instanceof HttpError) {
          return { ...error.errorMessage(), request: { body: request.body } };
        }
        return toFailsafeOutput({ error, requestBody: request.body });
      }
      throw error;
    }
  },
});

function freshsalesUrlOf({ url, alias }: { url: string; alias: string }): string {
  if (url === '') {
    throw new Error('URL is required.');
  }
  const baseUrl = freshsalesClient.getBaseUrl(alias);
  const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//') || url.startsWith('\\');
  if (!isAbsolute) {
    return `${baseUrl}/${url.replace(/^\/+/, '')}`;
  }
  const { host } = new URL(baseUrl);
  const refusal = `The URL must be on https://${host}, so your Freshsales API key is not sent anywhere else.`;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(refusal);
  }
  if (parsed.protocol !== 'https:' || parsed.host !== host || parsed.username !== '' || parsed.password !== '') {
    throw new Error(refusal);
  }
  return parsed.toString();
}

function urlOf(value: unknown): string {
  return freshsalesClient.isRecord(value) && typeof value['url'] === 'string' ? value['url'].trim() : '';
}

function methodOf(value: unknown): HttpMethod {
  const method = Object.values(HttpMethod).find((candidate) => candidate === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function stringMap(value: unknown): Record<string, string> {
  if (!freshsalesClient.isRecord(value)) {
    return {};
  }
  const entries: [string, string][] = [];
  for (const [key, item] of Object.entries(value)) {
    const text = Array.isArray(item) ? item.filter(isScalar).map(String).join(',') : isScalar(item) ? String(item) : undefined;
    if (text !== undefined) {
      entries.push([key, text]);
    }
  }
  return Object.fromEntries(entries);
}

function isScalar(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function extensionOf(headers: unknown): string {
  const raw = freshsalesClient.isRecord(headers) ? headers['content-type'] : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const type = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[type] ?? 'txt';
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): HttpRequest['body'] {
  if (body === undefined || body === null) {
    return undefined;
  }
  if (!bodyType) {
    return freshsalesClient.isRecord(body) || Array.isArray(body) || typeof body === 'string' ? body : undefined;
  }
  if (bodyType === 'none' || !freshsalesClient.isRecord(body)) {
    return undefined;
  }
  const data = body['data'];
  if (bodyType !== 'form_data') {
    return freshsalesClient.isRecord(data) || Array.isArray(data) || typeof data === 'string' ? data : undefined;
  }
  const form = new FormData();
  for (const field of Array.isArray(data) ? data : []) {
    if (!freshsalesClient.isRecord(field) || typeof field['fieldName'] !== 'string') {
      continue;
    }
    const text = field['textFieldValue'];
    const file = freshsalesClient.isRecord(field['fileFieldValue']) ? field['fileFieldValue'] : {};
    if (field['fieldType'] === 'text' && typeof text === 'string' && text !== '') {
      form.append(field['fieldName'], text);
    } else if (field['fieldType'] === 'file' && Buffer.isBuffer(file['data'])) {
      const fileName = typeof file['filename'] === 'string' ? file['filename'] : 'file';
      form.append(field['fieldName'], new Blob([new Uint8Array(file['data'])], { type: contentTypeOf(fileName) }), fileName);
    }
  }
  return form;
}

function contentTypeOf(fileName: string): string {
  const extension = fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase();
  const wanted = extension === 'jpg' ? 'jpeg' : extension;
  const match = Object.entries(CONTENT_TYPE_EXTENSIONS).find(([, known]) => known === wanted);
  return match ? match[0] : 'application/octet-stream';
}

function authHeaders(apiKey: string): Record<string, string> {
  return { Authorization: `Token token=${apiKey.trim()}` };
}

function requestHeaders({ apiKey, userHeaders }: { apiKey: string; userHeaders: Record<string, string> }): Record<string, string> {
  const own = Object.entries(userHeaders).filter(([key]) => key.toLowerCase() !== 'authorization');
  return { ...Object.fromEntries(own), ...authHeaders(apiKey) };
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
