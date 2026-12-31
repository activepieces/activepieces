import { createCustomApiCallAction, httpClient, HttpMethod, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';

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

let verifiedTlsAgent: Promise<unknown> | undefined;

const base = createCustomApiCallAction({
  auth: matomoAuth,
  props: {
    url: {
      description: 'Full URL, or a path relative to your Matomo address.',
      placeholder: '/index.php?module=API&method=API.getMatomoVersion&format=JSON',
    },
  },
  baseUrl: (auth) => (auth ? matomoApi.normaliseDomain(auth.props.domain) : ''),
});

export const matomoCustomApiCall = createAction({
  auth: matomoAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  async run({ auth, propsValue, files }) {
    const baseUrl = matomoApi.normaliseDomain(auth.props.domain);
    const rawUrl = rawUrlOf({ value: propsValue.url });
    const url = urlOf({ text: rawUrl, baseUrl });
    const request = {
      method: methodOf({ value: propsValue.method }),
      url,
      headers: {
        ...stringRecord({ value: propsValue.headers, listSeparator: ', ' }),
        Authorization: `Bearer ${auth.props.tokenAuth}`,
      },
      queryParams: stringRecord({ value: propsValue.queryParams, listSeparator: ',' }),
      timeout: typeof propsValue.timeout === 'number' && propsValue.timeout > 0 ? propsValue.timeout * 1000 : 0,
      followRedirects: propsValue.followRedirects !== false,
      body: bodyOf({ body: propsValue.body, bodyType: propsValue.body_type }),
      responseType: propsValue.response_is_binary ? ('arraybuffer' as const) : ('json' as const),
      redactBodyInErrors: true,
    };
    try {
      const response = await httpClient.sendRequest(request, { dispatcher: await verifiedTls() });
      const data: unknown = response.body;
      if (propsValue.response_is_binary && (Buffer.isBuffer(data) || data instanceof ArrayBuffer)) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        const fileName = `output.${extensionOf({ headers: response.headers })}`;
        return { status: response.status, headers: response.headers, body: await files.write({ fileName, data: buffer }) };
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

function verifiedTls(): Promise<unknown> {
  verifiedTlsAgent ??= import('undici').then(({ Agent }) => new Agent({ connect: { rejectUnauthorized: true } }));
  return verifiedTlsAgent;
}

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
  const origin = new URL(baseUrl).origin;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith('//')) {
    const parsed = new URL(text, baseUrl);
    if (parsed.origin !== origin || parsed.username || parsed.password) {
      throw new Error(`The URL must be on ${origin}, so your Matomo auth token is not sent anywhere else.`);
    }
    return parsed.toString();
  }
  return `${baseUrl.replace(/\/+$/, '')}/${text.replace(/^\/+/, '')}`;
}

function extensionOf({ headers }: { headers: unknown }): string {
  const raw = typeof headers === 'object' && headers !== null ? Reflect.get(headers, 'content-type') : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const contentType = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[contentType] ?? 'txt';
}

function stringRecord({ value, listSeparator }: { value: unknown; listSeparator: string }): Record<string, string> {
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
                ? entry.map((item) => textOf({ value: item })).join(listSeparator)
                : textOf({ value: entry }),
            ],
          ]
    )
  );
}

function textOf({ value }: { value: unknown }): string {
  if (value === undefined || value === null) {
    return '';
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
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
    const text = textOf({ value: Reflect.get(field, 'textFieldValue') });
    const file: unknown = Reflect.get(field, 'fileFieldValue');
    if (type === 'text' && text.length > 0) {
      form.append(name, text);
    }
    if (type === 'file' && typeof file === 'object' && file !== null) {
      const data: unknown = Reflect.get(file, 'data');
      const filename: unknown = Reflect.get(file, 'filename');
      if (Buffer.isBuffer(data)) {
        const fileName = typeof filename === 'string' ? filename : 'file';
        form.append(name, new Blob([new Uint8Array(data)], { type: contentTypeOf({ fileName }) }), fileName);
      }
    }
  }
  return form;
}

function contentTypeOf({ fileName }: { fileName: string }): string {
  const dot = fileName.lastIndexOf('.');
  const suffix = dot === -1 ? '' : fileName.slice(dot + 1).toLowerCase();
  const extension = suffix === 'jpg' ? 'jpeg' : suffix;
  return (
    Object.keys(CONTENT_TYPE_EXTENSIONS).find((type) => CONTENT_TYPE_EXTENSIONS[type] === extension) ??
    'application/octet-stream'
  );
}
