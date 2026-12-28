import {
  createCustomApiCallAction,
  httpClient,
  HttpMethod,
  HttpRequest,
  toFailsafeOutput,
} from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { cartloomBaseUrl } from '../api';
import { cartloomAuth } from '../auth';

const base = createCustomApiCallAction({
  auth: cartloomAuth,
  baseUrl: (auth) => (auth ? cartloomBaseUrl(auth.props.domain) : ''),
  props: {
    url: {
      description: "Full URL, or a path relative to your store's /api address.",
      placeholder: '/products/list',
    },
    headers: {
      description:
        'Your API key is added for you. For form fields, set Content-Type to application/x-www-form-urlencoded and use a JSON body.',
    },
    followRedirects: {
      description:
        'Not used: redirects are never followed, to protect your API key.',
    },
  },
});

export const cartloomCustomApiCall = createAction({
  auth: cartloomAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      "Send any request to the Cartloom API with this connection. Relative paths resolve to the store's https://<domain>.cartloom.com/api address. Full URLs are accepted only over https on that same store host. Redirects are never followed. Returns the HTTP status, headers and body.",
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
      url: resolveUrl({
        value: propsValue['url'],
        domain: auth.props.domain,
      }),
      headers: requestHeaders({
        headers: propsValue['headers'],
        bodyType: propsValue['body_type'],
        apiKey: auth.props.apiKey,
      }),
      queryParams: stringMap(propsValue['queryParams']),
      timeout: typeof timeout === 'number' && timeout > 0 ? timeout * 1000 : 0,
      followRedirects: false,
      body: bodyOf({
        body: propsValue['body'],
        bodyType: propsValue['body_type'],
      }),
      redactBodyInErrors: true,
    };
    if (binary) {
      request.responseType = 'arraybuffer';
    }
    try {
      const response = await httpClient.sendRequest(request);
      const data: unknown = response.body;
      if (binary && (data instanceof ArrayBuffer || Buffer.isBuffer(data))) {
        const buffer = Buffer.isBuffer(data)
          ? data
          : Buffer.from(new Uint8Array(data));
        const body = await files.write({
          fileName: `output.${extensionOf(response.headers)}`,
          data: buffer,
        });
        return { status: response.status, headers: response.headers, body };
      }
      return {
        status: response.status,
        headers: response.headers,
        body: data,
      };
    } catch (error) {
      if (propsValue['failsafe'] === true) {
        return toFailsafeOutput({ error, requestBody: request.body });
      }
      throw error;
    }
  },
});

function resolveUrl({
  value,
  domain,
}: {
  value: unknown;
  domain: string;
}): string {
  const raw =
    isRecord(value) && typeof value['url'] === 'string'
      ? value['url'].trim()
      : '';
  if (raw === '') {
    throw new Error('URL is required.');
  }
  const baseUrl = cartloomBaseUrl(domain);
  const store = safeUrl(baseUrl);
  if (
    store === undefined ||
    !store.hostname.endsWith(CARTLOOM_HOST_SUFFIX) ||
    !hasNoPortOrLogin(store)
  ) {
    throw new Error(
      'Check the Cartloom Domain in your connection. Enter only the part before .cartloom.com.'
    );
  }
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//');
  if (!absolute) {
    return `${baseUrl}/${raw.replace(/^\/+/, '')}`;
  }
  const parsed = safeUrl(raw);
  if (
    parsed === undefined ||
    parsed.protocol !== 'https:' ||
    parsed.hostname !== store.hostname ||
    !hasNoPortOrLogin(parsed)
  ) {
    throw new Error(
      `The URL must be https on ${store.hostname}, with no port, username or password, so your Cartloom API key is not sent anywhere else.`
    );
  }
  return parsed.toString();
}

function hasNoPortOrLogin(url: URL): boolean {
  return url.port === '' && url.username === '' && url.password === '';
}

function safeUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function methodOf(value: unknown): HttpMethod {
  const method = Object.values(HttpMethod).find((option) => option === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function requestHeaders({
  headers,
  bodyType,
  apiKey,
}: {
  headers: unknown;
  bodyType: unknown;
  apiKey: string;
}): Record<string, string> {
  const isForm = bodyType === 'form_data';
  const userEntries = Object.entries(stringMap(headers)).filter(([key]) => {
    const name = key.toLowerCase();
    return name !== 'x-api-key' && !(isForm && name === 'content-type');
  });
  return {
    ...Object.fromEntries(userEntries),
    'X-API-KEY': apiKey,
  };
}

function stringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }
  const entries = Object.entries(value).flatMap(
    ([key, item]): [string, string][] => {
      if (typeof item === 'string') {
        return [[key, item]];
      }
      if (Array.isArray(item)) {
        const parts = item.filter(
          (part): part is string => typeof part === 'string'
        );
        return parts.length > 0 ? [[key, parts.join(', ')]] : [];
      }
      return typeof item === 'number' || typeof item === 'boolean'
        ? [[key, String(item)]]
        : [];
    }
  );
  return Object.fromEntries(entries);
}

function bodyOf({
  body,
  bodyType,
}: {
  body: unknown;
  bodyType: unknown;
}): HttpRequest['body'] {
  if (body === undefined || body === null) {
    return undefined;
  }
  if (!bodyType) {
    return isRecord(body) || Array.isArray(body) || typeof body === 'string'
      ? body
      : undefined;
  }
  if (bodyType === 'none' || !isRecord(body)) {
    return undefined;
  }
  const data = body['data'];
  if (bodyType !== 'form_data') {
    return isRecord(data) || Array.isArray(data) || typeof data === 'string'
      ? data
      : undefined;
  }
  return formOf(data);
}

function formOf(data: unknown): FormData {
  const form = new FormData();
  for (const field of Array.isArray(data) ? data : []) {
    if (!isRecord(field) || typeof field['fieldName'] !== 'string') {
      continue;
    }
    const text = field['textFieldValue'];
    const file = isRecord(field['fileFieldValue'])
      ? field['fileFieldValue']
      : {};
    if (field['fieldType'] === 'text' && typeof text === 'string' && text !== '') {
      form.append(field['fieldName'], text);
    } else if (field['fieldType'] === 'file' && Buffer.isBuffer(file['data'])) {
      form.append(
        field['fieldName'],
        new Blob([new Uint8Array(file['data'])]),
        typeof file['filename'] === 'string' ? file['filename'] : undefined
      );
    }
  }
  return form;
}

function extensionOf(headers: unknown): string {
  const raw = isRecord(headers) ? headers['content-type'] : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const type =
    typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[type] ?? 'txt';
}

const CARTLOOM_HOST_SUFFIX = '.cartloom.com';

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
