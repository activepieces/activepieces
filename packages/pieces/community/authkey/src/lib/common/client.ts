import {
  httpClient,
  HttpError,
  HttpMethod,
  HttpRequest,
  QueryParams,
} from '@activepieces/pieces-common';

async function get({
  apiKey,
  url = AUTHKEY_API_URL,
  query,
}: {
  apiKey: string;
  url?: string;
  query: Record<string, QueryValue>;
}): Promise<unknown> {
  const key = requireKey({ apiKey });
  const request: HttpRequest = {
    method: HttpMethod.GET,
    url,
    queryParams: buildQuery({ query: { ...query, authkey: key } }),
    headers: { Accept: 'application/json' },
  };
  return send({ request, apiKey: key });
}

async function postJson({
  apiKey,
  url = AUTHKEY_WHATSAPP_URL,
  body,
}: {
  apiKey: string;
  url?: string;
  body: Record<string, unknown>;
}): Promise<unknown> {
  const key = requireKey({ apiKey });
  const request: HttpRequest = {
    method: HttpMethod.POST,
    url,
    headers: {
      Authorization: `Basic ${key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: stripEmpty({ value: body }),
  };
  return send({ request, apiKey: key });
}

function buildQuery({ query }: { query: Record<string, QueryValue> }): QueryParams {
  return Object.fromEntries(
    Object.entries(query)
      .filter((entry): entry is [string, string | number | boolean] => !isEmpty(entry[1]))
      .map(([key, value]) => [key, String(value)])
  );
}

function parseBody({ body }: { body: unknown }): unknown {
  if (typeof body !== 'string') {
    return body;
  }
  const trimmed = body.trim();
  if (!trimmed) {
    return {};
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return { response: trimmed };
  }
}

function describeError({ error, apiKey }: { error: unknown; apiKey: string }): string {
  if (error instanceof HttpError) {
    const status = error.response.status;
    const body = bodyText({ body: parseBody({ body: error.response.body }) });
    if (status === 401 || status === 403) {
      return redact({
        text: `Authkey rejected the API key (HTTP ${status}). Reconnect with the Authkey from My Account > Profile in the Authkey console. Details: ${body}`,
        apiKey,
      });
    }
    return redact({
      text: `Authkey could not process the request (HTTP ${status}): ${body}. Check that the template ID, sender ID, DLT IDs and variables match what is approved in your Authkey console.`,
      apiKey,
    });
  }
  const reason = error instanceof Error ? error.message : String(error);
  return redact({
    text: `Could not reach Authkey: ${reason}. Check your internet connection and try again.`,
    apiKey,
  });
}

async function send({ request, apiKey }: { request: HttpRequest; apiKey: string }): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest(request);
    return parseBody({ body: response.body });
  } catch (error) {
    throw new Error(describeError({ error, apiKey }));
  }
}

function requireKey({ apiKey }: { apiKey: string }): string {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('The Authkey connection has no API key. Reconnect with the Authkey from My Account > Profile.');
  }
  return key;
}

function stripEmpty({ value }: { value: Record<string, unknown> }): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => !isEmpty(item))
      .map(([key, item]) => [key, isPlainObject(item) ? stripEmpty({ value: item }) : item])
      .filter(([, item]) => !isPlainObject(item) || Object.keys(item).length > 0)
  );
}

function isEmpty(value: unknown): value is undefined | null | '' {
  return value === undefined || value === null || value === '';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bodyText({ body }: { body: unknown }): string {
  if (typeof body === 'string') {
    return body;
  }
  if (isPlainObject(body) && typeof body['response'] === 'string') {
    return body['response'];
  }
  return JSON.stringify(body ?? '');
}

function redact({ text, apiKey }: { text: string; apiKey: string }): string {
  return apiKey ? text.split(apiKey).join('***') : text;
}

export const authkeyClient = { get, postJson, buildQuery, parseBody, describeError };

export const AUTHKEY_API_URL = 'https://api.authkey.io/request';
export const AUTHKEY_CONSOLE_URL = 'https://console.authkey.io';
export const AUTHKEY_WHATSAPP_URL = `${AUTHKEY_CONSOLE_URL}/restapi/requestjson.php`;
export const AUTHKEY_BALANCE_URL = `${AUTHKEY_CONSOLE_URL}/restapi/getbalance.php`;
export const AUTHKEY_2FA_VERIFY_URL = `${AUTHKEY_CONSOLE_URL}/api/2fa_verify.php`;

export type QueryValue = string | number | boolean | undefined | null;
