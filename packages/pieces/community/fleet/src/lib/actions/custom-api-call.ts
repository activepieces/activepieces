import { createCustomApiCallAction, httpClient, HttpMethod, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { fleetClient } from '../common/client';

const base = createCustomApiCallAction({
  auth: fleetAuth,
  description: 'Call any Fleet REST API endpoint with this connection. Use a path such as /hosts or /software/titles.',
  baseUrl: (auth) => (auth === undefined ? '' : fleetClient.apiBaseUrl(auth.props)),
  props: {
    url: {
      description: 'A path such as /hosts, resolved against your Fleet server /api/v1/fleet.',
      placeholder: '/hosts',
    },
  },
});

export const fleetCustomApiCall = createAction({
  auth: fleetAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status Code', format: 'number' },
      { key: 'body', label: 'Body' },
    ],
  },
  aiMetadata: {
    description:
      'Sends any request to the Fleet REST API under the connection server /api/v1/fleet with the connection API token, for endpoints the other actions do not cover. Returns the status and body. Can change data depending on the method.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  async run({ auth, propsValue, files }) {
    const credentials = auth.props;
    const request = {
      method: methodOf({ value: propsValue.method }),
      url: fleetClient.resolveCustomUrl({ auth: credentials, value: propsValue.url }),
      headers: headersOf({ custom: stringRecord({ value: propsValue.headers }), auth: fleetClient.authHeaders(credentials) }),
      queryParams: stringRecord({ value: propsValue.queryParams }),
      timeout: timeoutOf({ value: propsValue.timeout }),
      followRedirects: false,
      body: bodyOf({ body: propsValue.body, bodyType: propsValue.body_type }),
      responseType: responseTypeOf({ binary: propsValue.response_is_binary === true }),
      redactBodyInErrors: true,
    };
    try {
      const response = await httpClient.sendRequest(request, { dispatcher: await fleetClient.verifiedTls() });
      const data: unknown = response.body;
      if (propsValue.response_is_binary === true && (Buffer.isBuffer(data) || data instanceof ArrayBuffer)) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        return { status: response.status, headers: response.headers, body: await files.write({ fileName: 'output.bin', data: buffer }) };
      }
      return { status: response.status, headers: response.headers, body: data };
    } catch (error) {
      if (propsValue.failsafe === true) {
        return toFailsafeOutput({ error, requestBody: request.body });
      }
      throw error;
    }
  },
});

export const fleetCustomApiCallInternals = { bodyOf, timeoutOf, headersOf };

function methodOf({ value }: { value: unknown }): HttpMethod {
  const method = Object.values(HttpMethod).find((option) => option === value);
  if (method === undefined) {
    throw new Error('Method is required.');
  }
  return method;
}

function responseTypeOf({ binary }: { binary: boolean }): 'arraybuffer' | 'json' {
  return binary ? 'arraybuffer' : 'json';
}

function headersOf({ custom, auth }: { custom: Record<string, string>; auth: Record<string, string> }): Record<string, string> {
  const withoutAuth = Object.fromEntries(Object.entries(custom).filter(([key]) => key.toLowerCase() !== 'authorization'));
  const hasAccept = Object.keys(withoutAuth).some((key) => key.toLowerCase() === 'accept');
  return { ...(hasAccept ? {} : { Accept: auth['Accept'] }), ...withoutAuth, Authorization: auth['Authorization'] };
}

function stringRecord({ value }: { value: unknown }): Record<string, string> {
  if (value === null || typeof value !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      entry === undefined || entry === null ? [] : [[key, typeof entry === 'string' ? entry : JSON.stringify(entry)]]
    )
  );
}

function jsonBodyOf({ data }: { data: unknown }): Record<string, unknown> | unknown[] {
  const parsed = typeof data === 'string' ? parseJsonBody({ text: data }) : data;
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (parsed !== null && typeof parsed === 'object') {
    return Object.fromEntries(Object.entries(parsed));
  }
  throw new Error('JSON Body must be a JSON object or array.');
}

function parseJsonBody({ text }: { text: string }): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('JSON Body is not valid JSON. Check the text or switch Body Type to Raw.');
  }
}

function timeoutOf({ value }: { value: unknown }): number {
  const seconds = typeof value === 'number' ? value : typeof value === 'string' && value.trim().length > 0 ? Number(value) : NaN;
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : CUSTOM_CALL_TIMEOUT_MS;
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): string | Record<string, unknown> | unknown[] | undefined {
  if (bodyType === undefined || bodyType === null || bodyType === 'none' || body === null || typeof body !== 'object') {
    return undefined;
  }
  const data: unknown = 'data' in body ? body.data : undefined;
  if (data === undefined || data === null) {
    return undefined;
  }
  if (bodyType === 'raw') {
    return typeof data === 'string' ? data : JSON.stringify(data);
  }
  if (bodyType === 'json') {
    return jsonBodyOf({ data });
  }
  if (bodyType === 'form_data') {
    throw new Error('Form Data bodies are not supported for Fleet. Use a JSON or Raw body.');
  }
  return undefined;
}

const CUSTOM_CALL_TIMEOUT_MS = 60000;
