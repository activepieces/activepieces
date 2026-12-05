import { createCustomApiCallAction, httpClient, HttpMethod, HttpRequest, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { spotifyCommon } from '../common';
import { spotifyTransport } from '../common/client';
import { spotifyOutputSchemas } from '../output-schemas';

const base = createCustomApiCallAction({
  auth: spotifyCommon.authentication,
  baseUrl: () => spotifyTransport.apiUrl,
  props: {
    url: {
      description: `Full URL, or a path relative to ${spotifyTransport.apiUrl}`,
      placeholder: '/me/playlists',
    },
  },
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.access_token}`,
  }),
});

function fullUrlOf(value: unknown): string {
  const raw = isRecord(value) && typeof value['url'] === 'string' ? value['url'].trim() : '';
  if (raw === '') {
    throw new Error('URL is required.');
  }
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//');
  if (!absolute) {
    return `${spotifyTransport.apiUrl}/${raw.replace(/^\/+/, '')}`;
  }
  const allowed = new URL(spotifyTransport.apiUrl);
  const parsed = safeUrl(raw);
  if (parsed === undefined || parsed.protocol !== 'https:' || parsed.host !== allowed.host || parsed.username !== '' || parsed.password !== '') {
    throw new Error(`The URL must be on ${allowed.origin}, so your Spotify access token is not sent anywhere else.`);
  }
  return parsed.toString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

function methodOf(value: unknown): HttpMethod {
  const method = Object.values(HttpMethod).find((option) => option === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function stringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }
  const entries = Object.entries(value).flatMap(([key, item]): [string, string][] => {
    if (key.toLowerCase() === 'authorization') {
      return [];
    }
    if (typeof item === 'string') {
      return [[key, item]];
    }
    if (Array.isArray(item)) {
      const parts = item.filter((part): part is string => typeof part === 'string');
      return parts.length > 0 ? [[key, parts.join(', ')]] : [];
    }
    return typeof item === 'number' || typeof item === 'boolean' ? [[key, String(item)]] : [];
  });
  return Object.fromEntries(entries);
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
    if (field['fieldType'] === 'text' && typeof text === 'string' && text !== '') {
      form.append(field['fieldName'], text);
    } else if (field['fieldType'] === 'file' && Buffer.isBuffer(file['data'])) {
      form.append(field['fieldName'], new Blob([new Uint8Array(file['data'])]), typeof file['filename'] === 'string' ? file['filename'] : undefined);
    }
  }
  return form;
}

function extensionOf(headers: unknown): string {
  const raw = isRecord(headers) ? headers['content-type'] : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const type = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return CONTENT_TYPE_EXTENSIONS[type] ?? 'txt';
}

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
  'application/json': 'json',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/octet-stream': 'bin',
  'text/plain': 'txt',
  'text/html': 'html',
  'text/csv': 'csv',
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
};

export const spotifyCustomApiCall = createAction({
  auth: spotifyCommon.authentication,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  outputSchema: spotifyOutputSchemas['customApiCall'],
  props: base.props,
  propertyGroups: base.propertyGroups,
  async run({ auth, propsValue, files }) {
    const timeout = propsValue['timeout'];
    const binary = propsValue['response_is_binary'] === true;
    const request: HttpRequest = {
      method: methodOf(propsValue['method']),
      url: fullUrlOf(propsValue['url']),
      headers: { ...stringMap(propsValue['headers']), Authorization: `Bearer ${auth.access_token}` },
      queryParams: stringMap(propsValue['queryParams']),
      timeout: typeof timeout === 'number' && timeout > 0 ? timeout * 1000 : 0,
      followRedirects: propsValue['followRedirects'] === true,
      body: bodyOf({ body: propsValue['body'], bodyType: propsValue['body_type'] }),
      redactBodyInErrors: true,
    };
    if (binary) {
      request.responseType = 'arraybuffer';
    }
    try {
      const response = await httpClient.sendRequest(request, { dispatcher: await spotifyTransport.getDispatcher() });
      const data: unknown = response.body;
      if (binary && (data instanceof ArrayBuffer || Buffer.isBuffer(data))) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        const body = await files.write({ fileName: `output.${extensionOf(response.headers)}`, data: buffer });
        return { status: response.status, headers: response.headers, body };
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
