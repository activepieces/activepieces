import { createCustomApiCallAction, httpClient, HttpMethod, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { successFactorsAuth } from '../auth';
import { successFactorsHttp } from '../common/http';

const base = createCustomApiCallAction({
  auth: successFactorsAuth,
  baseUrl: (auth) =>
    auth
      ? `${successFactorsHttp.normalizeApiServerUrl(auth.props.api_server_url)}${successFactorsHttp.ODATA_V2_PATH}`
      : '',
  authMapping: async () => ({}),
});

function methodOf(value: unknown): HttpMethod {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!normalized) {
    throw new Error('Method is required.');
  }
  const method = Object.values(HttpMethod).find((option) => option === normalized);
  if (!method) {
    throw new Error(`Method must be one of ${Object.values(HttpMethod).join(', ')}.`);
  }
  return method;
}

function resolveUrl({ value, apiServerUrl }: { value: unknown; apiServerUrl: string }): string {
  const raw = successFactorsHttp.readCustomApiUrl(value);
  successFactorsHttp.assertCustomApiUrl({ value: raw, apiServerUrl });
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  const path = url.startsWith('/') ? url : `/${url}`;
  const odataPath = successFactorsHttp.ODATA_V2_PATH;
  const relative = /^\/odata\/v2(?=[/?#(]|$)/.test(path)
    ? path.slice(odataPath.length)
    : path;
  return `${apiServerUrl}${odataPath}${relative}`;
}

function extensionOf(contentType: unknown): string {
  const raw = Array.isArray(contentType) ? contentType[0] : contentType;
  const type = typeof raw === 'string' ? raw.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[type] ?? 'txt';
}

function stringRecord(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      entry === undefined || entry === null || key.toLowerCase() === 'authorization'
        ? []
        : [[key, typeof entry === 'string' ? entry : JSON.stringify(entry)]],
    ),
  );
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): unknown {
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
    if (typeof data === 'string') {
      return data;
    }
    return isJsonPrimitive(data) ? JSON.stringify(data) : data ?? undefined;
  }
  if (bodyType === 'form_data' && Array.isArray(data)) {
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
      } else if (typeof textValue === 'string') {
        form.append(name, textValue);
      }
    }
    return form;
  }
  return undefined;
}

function isJsonPrimitive(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function jsonContentTypeOf({ body, bodyType }: { body: unknown; bodyType: unknown }): Record<string, string> {
  if (bodyType !== 'json' || typeof body !== 'object' || body === null) {
    return {};
  }
  return isJsonPrimitive(Reflect.get(body, 'data')) ? { 'Content-Type': 'application/json' } : {};
}

function legacyBodyOf({ body }: { body: unknown }): string | Record<string, unknown> | unknown[] | undefined {
  if (typeof body === 'string' || Array.isArray(body)) {
    return body;
  }
  return typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : undefined;
}

const { followRedirects: _followRedirects, ...PROPS } = base.props;

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
  'application/json': 'json',
  'application/pdf': 'pdf',
  'application/xml': 'xml',
  'application/atom+xml': 'xml',
  'text/xml': 'xml',
  'application/zip': 'zip',
  'application/gzip': 'gz',
  'application/octet-stream': 'bin',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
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
};

export const successFactorsCustomApiCall = createAction({
  auth: successFactorsAuth,
  name: base.name,
  displayName: base.displayName,
  description:
    "Make a request to any SAP SuccessFactors OData V2 endpoint, e.g. /User('admin') or /PerPerson. The access token is added for you.",
  audience: 'human',
  classification: 'WRITE',
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status Code', format: 'number' },
      { key: 'body', label: 'Body' },
      {
        key: 'response',
        label: 'Failed Response',
        description: "Only set when 'Return Error as Output' is on and the request failed.",
        children: [
          { key: 'status', label: 'Status Code', format: 'number' },
          { key: 'body', label: 'Body' },
        ],
      },
      {
        key: 'request',
        label: 'Failed Request',
        description: "Only set when 'Return Error as Output' is on and the request failed. The request body is redacted.",
        children: [{ key: 'body', label: 'Body' }],
      },
    ],
  },
  aiMetadata: {
    description:
      'Sends any request to the SAP SuccessFactors OData V2 API (<api server>/odata/v2) with the connection access token, for endpoints the other actions do not cover. Returns the status code and the response body (response headers are in the step output too). Can change data depending on the method and endpoint.',
    idempotent: false,
  },
  props: PROPS,
  propertyGroups: base.propertyGroups,
  async run({ auth, propsValue, files }) {
    const apiServerUrl = successFactorsHttp.normalizeApiServerUrl(auth.props.api_server_url);
    const url = resolveUrl({ value: propsValue.url, apiServerUrl });
    const accessToken = successFactorsHttp.requireAccessToken(auth.access_token);
    const request = {
      method: methodOf(propsValue.method),
      url,
      headers: {
        Accept: 'application/json',
        ...jsonContentTypeOf({ body: propsValue.body, bodyType: propsValue.body_type }),
        ...stringRecord(propsValue.headers),
        Authorization: `Bearer ${accessToken}`,
      },
      queryParams: stringRecord(propsValue.queryParams),
      timeout: typeof propsValue.timeout === 'number' && propsValue.timeout > 0 ? propsValue.timeout * 1000 : 0,
      followRedirects: false,
      body: bodyOf({ body: propsValue.body, bodyType: propsValue.body_type }),
      responseType: propsValue.response_is_binary ? ('arraybuffer' as const) : ('json' as const),
      redactBodyInErrors: true,
    };
    try {
      const response = await httpClient.sendRequest(request, {
        dispatcher: await successFactorsHttp.verifiedTlsDispatcher(),
      });
      const data: unknown = response.body;
      if (propsValue.response_is_binary && (Buffer.isBuffer(data) || data instanceof ArrayBuffer)) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        return {
          status: response.status,
          headers: response.headers,
          body: await files.write({
            fileName: `output.${extensionOf(response.headers?.['content-type'])}`,
            data: buffer,
          }),
        };
      }
      return { status: response.status, headers: response.headers, body: data };
    } catch (error) {
      if (propsValue.failsafe) {
        return toFailsafeOutput({
          error:
            successFactorsHttp.readErrorStatus(error) === undefined
              ? successFactorsHttp.toSuccessFactorsError({ error, timeoutMs: request.timeout })
              : error,
          requestBody: '[redacted]',
        });
      }
      throw successFactorsHttp.toSuccessFactorsError({ error, timeoutMs: request.timeout });
    }
  },
});
