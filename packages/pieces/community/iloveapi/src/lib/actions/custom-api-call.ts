import {
  HttpMethod,
  HttpRequest,
  createCustomApiCallAction,
  httpClient,
  toFailsafeOutput,
} from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { iloveapiAuth } from '../common/auth';
import { iLoveApi } from '../common/client';
import { iloveSchemas } from '../common/schemas';

const CUSTOM_API_BASE = 'https://api.ilovepdf.com/v1';

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
  'application/json': 'json',
  'application/pdf': 'pdf',
  'application/xml': 'xml',
  'text/xml': 'xml',
  'application/zip': 'zip',
  'application/octet-stream': 'bin',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'text/plain': 'txt',
  'text/html': 'html',
  'text/csv': 'csv',
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/heic': 'heic',
};

const base = createCustomApiCallAction({
  auth: iloveapiAuth,
  baseUrl: () => CUSTOM_API_BASE,
  props: {
    url: {
      description: `Path relative to ${CUSTOM_API_BASE}, or a full URL under it.`,
      placeholder: '/signature/list',
    },
  },
});

export const customApiCallAction = createAction({
  auth: iloveapiAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  outputSchema: iloveSchemas.customApiCall,
  props: base.props,
  propertyGroups: base.propertyGroups,
  async run({ auth, propsValue, files }) {
    const url = urlOf({ value: propsValue.url });
    const method = methodOf({ value: propsValue.method });
    const token = await iLoveApi.authenticate({ publicKey: auth.secret_text });
    const { body, headers: bodyHeaders } = await bodyOf({ body: propsValue.body, bodyType: propsValue.body_type });
    const request: HttpRequest = {
      method,
      url,
      headers: {
        ...stringRecord({ value: propsValue.headers }),
        Authorization: `Bearer ${token}`,
        ...bodyHeaders,
      },
      queryParams: stringRecord({ value: propsValue.queryParams }),
      timeout: propsValue.timeout ? propsValue.timeout * 1000 : 0,
      followRedirects: propsValue.followRedirects,
      responseType: propsValue.response_is_binary ? 'arraybuffer' : undefined,
      body,
      redactBodyInErrors: !propsValue.failsafe,
    };
    try {
      const response = await httpClient.sendRequest(request, { dispatcher: await iLoveApi.verifiedTls() });
      const data: unknown = response.body;
      if (propsValue.response_is_binary && Buffer.isBuffer(data)) {
        const fileName = `output.${extensionOf({ headers: response.headers })}`;
        return { status: response.status, headers: response.headers, body: await files.write({ fileName, data }) };
      }
      return { status: response.status, headers: response.headers, body: data };
    } catch (error) {
      if (propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: request.body });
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

function urlOf({ value }: { value: unknown }): string {
  const raw = value !== null && typeof value === 'object' ? Reflect.get(value, 'url') : undefined;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') {
    throw new Error('URL is required.');
  }
  const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith('//');
  const target = isAbsolute ? text : `${CUSTOM_API_BASE}/${text.replace(/^\/+/, '')}`;
  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    throw new Error('URL is not valid.');
  }
  const base = new URL(CUSTOM_API_BASE);
  const segments = parsed.pathname.split('/');
  if (
    parsed.origin !== base.origin ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    !parsed.pathname.startsWith(`${base.pathname}/`) ||
    segments.includes('..') ||
    segments.includes('.') ||
    /%2e|%2f|%5c|\\/i.test(text)
  ) {
    throw new Error(`Custom API Call only sends your iLoveAPI credentials to ${CUSTOM_API_BASE}/...`);
  }
  return target;
}

async function bodyOf({
  body,
  bodyType,
}: {
  body: unknown;
  bodyType: unknown;
}): Promise<{ body: unknown; headers: Record<string, string> }> {
  if (typeof body !== 'object' || body === null || bodyType === 'none') {
    return { body: undefined, headers: {} };
  }
  if (!bodyType) {
    return { body, headers: {} };
  }
  const data: unknown = Reflect.get(body, 'data');
  if (bodyType !== 'form_data') {
    return { body: data, headers: {} };
  }
  const { default: FormDataCtor } = await import('form-data');
  const form = new FormDataCtor();
  for (const field of Array.isArray(data) ? data : []) {
    const name: unknown = Reflect.get(field, 'fieldName');
    const text: unknown = Reflect.get(field, 'textFieldValue');
    const file: unknown = Reflect.get(field, 'fileFieldValue');
    if (typeof name !== 'string') {
      continue;
    }
    if (Reflect.get(field, 'fieldType') === 'file') {
      if (typeof file === 'object' && file !== null) {
        const filename: unknown = Reflect.get(file, 'filename');
        form.append(name, Reflect.get(file, 'data'), {
          filename: typeof filename === 'string' ? filename : undefined,
        });
      }
    } else if (typeof text === 'number' || (typeof text === 'string' && text !== '')) {
      form.append(name, String(text));
    }
  }
  return { body: form, headers: form.getHeaders() };
}

function extensionOf({ headers }: { headers: unknown }): string {
  const raw = typeof headers === 'object' && headers !== null ? Reflect.get(headers, 'content-type') : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const contentType = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[contentType] ?? 'txt';
}

function stringRecord({ value }: { value: unknown }): Record<string, string> {
  if (typeof value !== 'object' || value === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      entry === undefined || entry === null
        ? []
        : [[key, Array.isArray(entry) ? entry.join(',') : typeof entry === 'string' ? entry : JSON.stringify(entry)]]
    )
  );
}
