import { createCustomApiCallAction, httpClient, HttpMethod, HttpRequest, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import mime from 'mime-types';
import { alttextifyAuth } from '../common/auth';
import { ALTTEXTIFY_BASE_URL, verifiedTlsDispatcher } from '../common/client';
import { alttextifySchemas } from '../common/schemas';

const base = createCustomApiCallAction({
  auth: alttextifyAuth,
  baseUrl: () => ALTTEXTIFY_BASE_URL,
  authMapping: async (auth) => ({ 'X-API-Key': auth.secret_text.trim() }),
});

export const customApiCallAction = createAction({
  auth: alttextifyAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  outputSchema: alttextifySchemas.customApiCall,
  async run({ auth, propsValue, files }) {
    const binary = propsValue['response_is_binary'] === true;
    const timeout = propsValue['timeout'];
    const body = bodyOf({ body: propsValue['body'], bodyType: propsValue['body_type'] });
    const userHeaders = stringMap(propsValue['headers']);
    const headers = body instanceof FormData
      ? Object.fromEntries(Object.entries(userHeaders).filter(([key]) => key.toLowerCase() !== 'content-type'))
      : userHeaders;
    const request: HttpRequest = {
      method: methodOf(propsValue['method']),
      url: urlOf(propsValue['url']),
      headers: { ...headers, 'X-API-Key': auth.secret_text.trim() },
      queryParams: stringMap(propsValue['queryParams']),
      timeout: typeof timeout === 'number' && timeout > 0 ? timeout * 1000 : 0,
      followRedirects: typeof propsValue['followRedirects'] === 'boolean' ? propsValue['followRedirects'] : undefined,
      body,
      redactBodyInErrors: true,
    };
    if (binary) {
      request.responseType = 'arraybuffer';
    }
    try {
      const response = await httpClient.sendRequest(request, { dispatcher: await verifiedTlsDispatcher() });
      const data: unknown = response.body;
      if (binary && (data instanceof ArrayBuffer || Buffer.isBuffer(data))) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        return { status: response.status, headers: response.headers, body: await files.write({ fileName: `output.${extensionOf(response.headers)}`, data: buffer }) };
      }
      return { status: response.status, headers: response.headers, body: data };
    } catch (error) {
      if (propsValue['failsafe'] === true) {
        return toFailsafeOutput({ error, requestBody: '[redacted]' });
      }
      throw error;
    }
  },
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function methodOf(value: unknown): HttpMethod {
  const method = Object.values(HttpMethod).find((candidate) => candidate === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function urlOf(value: unknown): string {
  const url = isRecord(value) && typeof value['url'] === 'string' ? value['url'].trim() : '';
  if (url === '') {
    throw new Error('URL is required.');
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return `${ALTTEXTIFY_BASE_URL}/${url.replace(/^\/+/, '')}`;
}

function stringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }
  const entries: [string, string][] = [];
  for (const [key, item] of Object.entries(value)) {
    if (key.toLowerCase() === 'x-api-key') continue;
    if (Array.isArray(item)) {
      entries.push([key, item.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(',')]);
    } else if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
      entries.push([key, String(item)]);
    } else if (item !== null && item !== undefined) {
      entries.push([key, JSON.stringify(item)]);
    }
  }
  return Object.fromEntries(entries);
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): HttpRequest['body'] {
  if (body === undefined || body === null) {
    return undefined;
  }
  if (!bodyType) {
    return jsonBody(body);
  }
  if (bodyType === 'none' || !isRecord(body)) {
    return undefined;
  }
  const data = body['data'];
  if (bodyType !== 'form_data') {
    return jsonBody(data);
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

function jsonBody(value: unknown): HttpRequest['body'] {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  return isRecord(value) || Array.isArray(value) || typeof value === 'string' ? value : undefined;
}

function extensionOf(headers: unknown): string {
  const raw = isRecord(headers) ? headers['content-type'] : undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const extension = typeof value === 'string' ? mime.extension(value.split(';')[0].trim()) : false;
  return typeof extension === 'string' ? extension : 'bin';
}
