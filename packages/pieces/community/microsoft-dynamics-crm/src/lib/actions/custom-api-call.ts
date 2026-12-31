import { createCustomApiCallAction, httpClient, HttpMethod, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { dynamicsCRMAuth } from '../auth';
import { dynamicsClientInternals } from '../common/client';
import { dynamicsHostUrl } from '../common/host-url';

const API_DATA_SEGMENT = '/api/data/';

function apiBaseOf({ props }: { props: Record<string, unknown> | undefined }): string {
  return dynamicsHostUrl.getApiBaseUrl({ hostUrl: props?.['hostUrl'], proxyUrl: props?.['proxyUrl'] });
}

const base = createCustomApiCallAction({
  auth: dynamicsCRMAuth,
  baseUrl: (auth) => {
    if (!auth?.props) {
      return '';
    }
    return apiBaseOf({ props: auth.props });
  },
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.access_token}`,
  }),
  props: { url: { placeholder: '/accounts?$top=5' } },
});

function methodOf({ value }: { value: unknown }): HttpMethod {
  const method = Object.values(HttpMethod).find((option) => option === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function allowedPrefixesOf({ props }: { props: Record<string, unknown> | undefined }): { origin: string; pathPrefix: string }[] {
  const bases = [apiBaseOf({ props }), ...dynamicsHostUrl.getEnvironmentApiUrls(props?.['hostUrl'])].map((value) => new URL(value));
  return bases.map((parsed) => ({
    origin: parsed.origin.toLowerCase(),
    pathPrefix: parsed.pathname.slice(0, parsed.pathname.toLowerCase().indexOf(API_DATA_SEGMENT) + API_DATA_SEGMENT.length),
  }));
}

function urlOf({ value, props }: { value: unknown; props: Record<string, unknown> | undefined }): string {
  const raw = typeof value === 'object' && value !== null ? Reflect.get(value, 'url') : undefined;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length === 0) {
    throw new Error('URL is required.');
  }
  const path = text.split(/[?#]/, 1)[0];
  if (path.includes('\\')) {
    throw new Error('The URL path must not contain backslashes.');
  }
  if (path.split('/').some((part) => part === '..' || part === '.' || /^%2e(%2e)?$/i.test(part) || /%2f|%5c/i.test(part))) {
    throw new Error('The URL path must not contain "." or ".." segments or encoded slashes.');
  }
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith('//');
  const apiBase = apiBaseOf({ props });
  const parsed = new URL(absolute ? text : `${apiBase}/${text.replace(/^\/+/, '')}`);
  const permitted = allowedPrefixesOf({ props }).some(
    (allowed) => parsed.origin.toLowerCase() === allowed.origin && parsed.pathname.startsWith(allowed.pathPrefix)
  );
  if (!permitted || parsed.username || parsed.password) {
    throw new Error(`The URL must be under ${apiBase}, so your Dynamics 365 access token is not sent anywhere else.`);
  }
  return parsed.toString();
}

function extensionOf({ headers }: { headers: unknown }): string {
  const raw = typeof headers === 'object' && headers !== null ? Reflect.get(headers, 'content-type') : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const contentType = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[contentType] ?? 'bin';
}

function textOf({ value }: { value: unknown }): string {
  if (Array.isArray(value)) {
    return value.map((item) => textOf({ value: item })).join(',');
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function explainTlsError({ error }: { error: unknown }): unknown {
  const cause = error instanceof Error ? error.cause : undefined;
  const code: unknown = cause instanceof Error ? Reflect.get(cause, 'code') : undefined;
  if (typeof code !== 'string' || !TLS_ERROR_CODES.includes(code)) {
    return error;
  }
  return new Error(
    `The TLS certificate of your Dynamics 365 server or proxy is not trusted (${code}). Install a certificate from a trusted authority, then try again.`
  );
}

function stringRecord({ value }: { value: unknown }): Record<string, string> {
  if (typeof value !== 'object' || value === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      entry === undefined || entry === null || key.toLowerCase() === 'authorization'
        ? []
        : [[key, textOf({ value: entry })]]
    )
  );
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): FormData | string | Record<string, unknown> | unknown[] | undefined {
  if (!bodyType) {
    return legacyBodyOf({ body });
  }
  if (bodyType === 'none' || typeof body !== 'object' || body === null) {
    return undefined;
  }
  const data: unknown = Reflect.get(body, 'data');
  if (bodyType === 'raw') {
    return typeof data === 'string' ? data : undefined;
  }
  if (bodyType === 'json') {
    if (Array.isArray(data)) {
      return data;
    }
    return typeof data === 'object' && data !== null ? Object.fromEntries(Object.entries(data)) : undefined;
  }
  if (bodyType === 'form_data' && Array.isArray(data)) {
    const form = new FormData();
    for (const field of data) {
      const name: unknown = Reflect.get(field, 'fieldName');
      const text: unknown = Reflect.get(field, 'textFieldValue');
      const file: unknown = Reflect.get(field, 'fileFieldValue');
      if (typeof name !== 'string') {
        continue;
      }
      if (Reflect.get(field, 'fieldType') === 'file' && typeof file === 'object' && file !== null) {
        const fileData: unknown = Reflect.get(file, 'data');
        const filename: unknown = Reflect.get(file, 'filename');
        if (Buffer.isBuffer(fileData)) {
          form.append(name, new Blob([new Uint8Array(fileData)]), typeof filename === 'string' ? filename : 'file');
        }
      } else if (typeof text === 'string') {
        form.append(name, text);
      }
    }
    return form;
  }
  return undefined;
}

function legacyBodyOf({ body }: { body: unknown }): string | Record<string, unknown> | unknown[] | undefined {
  if (typeof body === 'string' || Array.isArray(body)) {
    return body;
  }
  return typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : undefined;
}

export const dynamicsCustomApiCall = createAction({
  auth: dynamicsCRMAuth,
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
      { key: 'body', label: 'Response Body', description: 'The parsed JSON response, or a file when Response is Binary is on.' },
      { key: 'recordUrl', value: 'headers.odata-entityid', label: 'Record URL', format: 'url', description: 'Address of the created or updated record, with its ID.' },
    ],
  },
  async run({ auth, propsValue, files }) {
    const responseType: 'arraybuffer' | 'json' = propsValue.response_is_binary ? 'arraybuffer' : 'json';
    try {
      const request = {
        method: methodOf({ value: propsValue.method }),
        url: urlOf({ value: propsValue.url, props: auth.props }),
        headers: {
          ...stringRecord({ value: propsValue.headers }),
          Authorization: `Bearer ${auth.access_token}`,
        },
        queryParams: stringRecord({ value: propsValue.queryParams }),
        timeout: typeof propsValue.timeout === 'number' && propsValue.timeout > 0 ? propsValue.timeout * 1000 : 0,
        followRedirects: propsValue['followRedirects'] !== false,
        body: bodyOf({ body: propsValue.body, bodyType: propsValue.body_type }),
        responseType,
        redactBodyInErrors: true,
      };
      const response = await httpClient.sendRequest(request, { dispatcher: await dynamicsClientInternals.verifiedTlsDispatcher() });
      const data: unknown = response.body;
      if (propsValue.response_is_binary && (Buffer.isBuffer(data) || data instanceof ArrayBuffer)) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        const fileName = `output.${extensionOf({ headers: response.headers })}`;
        return { status: response.status, headers: response.headers, body: await files.write({ fileName, data: buffer }) };
      }
      return { status: response.status, headers: response.headers, body: data };
    } catch (caught) {
      const error = explainTlsError({ error: caught });
      if (propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: '[redacted]' });
      }
      throw error;
    }
  },
});

const TLS_ERROR_CODES = [
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_HAS_EXPIRED',
  'ERR_TLS_CERT_ALTNAME_INVALID',
];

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
