import { createCustomApiCallAction, HttpMethod, HttpRequest, httpClient, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { getAuthorizationHeader, klaviyoAuth, KlaviyoAuthValue } from '../common/auth';
import { BASE_URL, CUSTOM_API_CALL_REVISION, isRecord, klaviyoTransport } from '../common/client';

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
  'application/json': 'json',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/gzip': 'gz',
  'application/octet-stream': 'bin',
  'application/xml': 'xml',
  'text/xml': 'xml',
  'text/csv': 'csv',
  'text/plain': 'txt',
  'text/html': 'html',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'audio/mpeg': 'mp3',
};

function klaviyoUrlOf(url: string): string {
  if (url === '') {
    throw new Error('URL is required.');
  }
  if (url.split(/[/?#\\]/).some((part) => /^(\.|%2e){1,2}$/i.test(part))) {
    throw new Error('The URL must not contain "." or ".." segments.');
  }
  const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//') || url.startsWith('\\');
  if (!isAbsolute) {
    return `${BASE_URL}/${url.replace(/^\/+/, '').replace(/^api(\/|$)/i, '')}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('The URL is not valid.');
  }
  const allowed = new URL(BASE_URL);
  const onKlaviyoApi =
    parsed.protocol === allowed.protocol &&
    parsed.host === allowed.host &&
    parsed.username === '' &&
    parsed.password === '' &&
    (parsed.pathname === allowed.pathname || parsed.pathname.startsWith(`${allowed.pathname}/`));
  if (!onKlaviyoApi) {
    throw new Error(`The URL must start with ${BASE_URL}/ or be a path relative to it.`);
  }
  return parsed.toString();
}

function urlOf(value: unknown): string {
  return isRecord(value) && typeof value['url'] === 'string' ? value['url'].trim() : '';
}

function methodOf(value: unknown): HttpMethod {
  const method = Object.values(HttpMethod).find((candidate) => candidate === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function stringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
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
  const raw = isRecord(headers) ? headers['content-type'] : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const type = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[type] ?? 'txt';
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
    if (field['fieldType'] === 'text' && typeof text === 'string') {
      form.append(field['fieldName'], text);
    } else if (field['fieldType'] === 'file' && Buffer.isBuffer(file['data'])) {
      form.append(field['fieldName'], new Blob([new Uint8Array(file['data'])]), typeof file['filename'] === 'string' ? file['filename'] : undefined);
    }
  }
  return form;
}

function authHeaders(auth: KlaviyoAuthValue): Record<string, string> {
  return { Authorization: getAuthorizationHeader(auth), revision: CUSTOM_API_CALL_REVISION, accept: 'application/vnd.api+json' };
}

function requestHeaders({ auth, userHeaders }: { auth: KlaviyoAuthValue; userHeaders: Record<string, string> }): Record<string, string> {
  const own = Object.entries(userHeaders).filter(([key]) => key.toLowerCase() !== 'authorization');
  const overridden = new Set(own.map(([key]) => key.toLowerCase()));
  const defaults = Object.entries(authHeaders(auth)).filter(([key]) => key === 'Authorization' || !overridden.has(key.toLowerCase()));
  return Object.fromEntries([...own, ...defaults]);
}

const base = createCustomApiCallAction({
  auth: klaviyoAuth,
  baseUrl: () => BASE_URL,
  authMapping: async (auth) => authHeaders(auth),
  props: {
    url: {
      description: `Full Klaviyo API URL, or a path relative to ${BASE_URL}`,
      placeholder: '/profiles',
    },
    headers: {
      description: `Authorization comes from your connection. Add a revision header to change the API version (default ${CUSTOM_API_CALL_REVISION}).`,
    },
  },
});

export const klaviyoCustomApiCallAction = createAction({
  auth: klaviyoAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  props: Object.fromEntries(Object.entries(base.props).filter(([key]) => key !== 'followRedirects')),
  propertyGroups: base.propertyGroups,
  classification: 'WRITE',
  audience: 'human',
  aiMetadata: {
    description:
      'Sends a raw authenticated request to the Klaviyo API (https://a.klaviyo.com/api) with revision 2025-04-15 unless a revision header is given. Needs a method and a path relative to that base; absolute URLs on other hosts are refused. Returns the HTTP status, response headers and body.',
    idempotent: false,
  },
  async run({ auth, propsValue, files }) {
    const method = methodOf(propsValue['method']);
    const url = klaviyoUrlOf(urlOf(propsValue['url']));
    const timeout = propsValue['timeout'];
    const request: HttpRequest = {
      method,
      url,
      headers: requestHeaders({ auth, userHeaders: stringMap(propsValue['headers']) }),
      queryParams: stringMap(propsValue['queryParams']),
      timeout: typeof timeout === 'number' && timeout > 0 ? timeout * 1000 : 0,
      followRedirects: false,
      redactBodyInErrors: true,
      body: bodyOf({ body: propsValue['body'], bodyType: propsValue['body_type'] }),
    };
    const binary = propsValue['response_is_binary'] === true;
    if (binary) {
      request.responseType = 'arraybuffer';
    }
    try {
      const response = await httpClient.sendRequest(request, { dispatcher: await klaviyoTransport.getDispatcher() });
      const data: unknown = response.body;
      if (binary && (data instanceof ArrayBuffer || Buffer.isBuffer(data))) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        return { status: response.status, headers: response.headers, body: await files.write({ fileName: `output.${extensionOf(response.headers)}`, data: buffer }) };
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
