import { createCustomApiCallAction, httpClient, HttpMethod, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction, OutputSchema } from '@activepieces/pieces-framework';
import { bettermodeAuth } from '../auth';
import { assertCustomCallUrl, assertRegion, bindTokenStore, getSession } from '../common/client';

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

const customApiCallOutputSchema: OutputSchema = {
  fields: [
    { key: 'status', label: 'Status Code', format: 'number' },
    { key: 'headers', label: 'Headers', dynamicKey: true },
    { key: 'body', label: 'Body' },
    {
      key: 'response',
      label: 'Error Response',
      description: 'Only when the request fails and Return Error as Output is on.',
      children: [
        { key: 'status', label: 'Error Status Code', format: 'number' },
        { key: 'body', label: 'Error Body' },
      ],
    },
    {
      key: 'request',
      label: 'Failed Request',
      description: 'Only when the request fails and Return Error as Output is on.',
      children: [{ key: 'body', label: 'Request Body' }],
    },
  ],
};

const base = createCustomApiCallAction({
  baseUrl: (auth) => (auth ? assertRegion(auth.props.region) : ''),
  auth: bettermodeAuth,
  props: {
    url: { description: 'Bettermode has one GraphQL endpoint: keep this URL and send a POST.', placeholder: 'https://api.bettermode.com' },
    body: { description: 'A GraphQL request, for example {"query": "{ network { name } }"}' },
  },
  authMapping: async (auth) => ({ Authorization: `Bearer ${(await getSession(auth.props)).token}` }),
});

export const bettermodeCustomApiCall = createAction({
  auth: bettermodeAuth,
  name: base.name,
  displayName: base.displayName,
  description: 'Send a GraphQL request to your Bettermode region. Your sign-in token is added for you.',
  audience: 'human',
  classification: 'WRITE',
  outputSchema: customApiCallOutputSchema,
  aiMetadata: {
    description:
      'Sends any GraphQL request to the Bettermode API of the connection region (https://api.bettermode.com or https://api.bettermode.de) with a token from the connection sign-in, for operations the other actions do not cover. Returns the status, headers and body. Can change data depending on the query.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  async run({ auth, propsValue, files, store }) {
    bindTokenStore({ credentials: auth.props, store });
    const region = assertRegion(auth.props.region);
    const url = urlOf({ value: propsValue.url, region });
    const method = methodOf({ value: propsValue.method });
    const session = await getSession(auth.props);
    const request = {
      method,
      url,
      headers: {
        ...stringRecord({ value: propsValue.headers }),
        Authorization: `Bearer ${session.token}`,
      },
      queryParams: stringRecord({ value: propsValue.queryParams }),
      timeout: typeof propsValue.timeout === 'number' && propsValue.timeout > 0 ? propsValue.timeout * 1000 : 0,
      followRedirects: propsValue.followRedirects === true,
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

function methodOf({ value }: { value: unknown }): HttpMethod {
  const method = Object.values(HttpMethod).find((option) => option === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function urlOf({ value, region }: { value: unknown; region: string }): string {
  const raw = typeof value === 'object' && value !== null ? Reflect.get(value, 'url') : undefined;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length === 0) {
    return region;
  }
  if (text.split(/[/?#]/).some((part) => part === '..' || part.toLowerCase() === '%2e%2e')) {
    throw new Error('The URL must not contain ".." segments.');
  }
  assertCustomCallUrl({ region, url: text });
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith('//')) {
    return new URL(text).toString();
  }
  return `${region.replace(/\/+$/, '')}/${text.replace(/^\/+/, '')}`;
}

function extensionOf({ headers }: { headers: unknown }): string {
  const raw = typeof headers === 'object' && headers !== null ? Reflect.get(headers, 'content-type') : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const contentType = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[contentType] ?? 'bin';
}

function stringRecord({ value }: { value: unknown }): Record<string, string> {
  if (typeof value !== 'object' || value === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      entry === undefined || entry === null ? [] : [[key, typeof entry === 'string' ? entry : JSON.stringify(entry)]]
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
