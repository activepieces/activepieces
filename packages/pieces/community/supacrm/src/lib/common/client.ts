import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import type { supacrmAuth } from './auth';

const DEFAULT_BASE_URL = 'https://app.supacrm.ai';
const ASK_TOOL = 'supacrm_ask';
const LOG_TOOL = 'supacrm_log';
const CHANNELS = ['email', 'linkedin', 'call', 'meeting', 'whatsapp', 'chat', 'event'];
const REMINDER_CHANNELS = ['call', 'email', 'linkedin', 'whatsapp'];
const OUTCOMES = [
  'sent',
  'talked',
  'no_answer',
  'replied',
  'booked',
  'declined',
  'accepted',
  'skipped',
  'resolved',
  'let_be',
];

function baseUrl({ value }: { value: string | undefined | null }): string {
  const raw = (value ?? '').trim().replace(/\/+$/, '').replace(/\/mcp$/, '');
  if (raw.length === 0) {
    return DEFAULT_BASE_URL;
  }
  if (!URL.canParse(raw)) {
    throw new Error('The Server URL on the supacrm connection is not a valid URL, e.g. https://crm.example.com');
  }
  const { protocol, search, hash, username, password } = new URL(raw);
  if (protocol !== 'https:' && protocol !== 'http:') {
    throw new Error('The Server URL on the supacrm connection must start with https:// or http://');
  }
  if (search.length > 0 || hash.length > 0 || username.length > 0 || password.length > 0) {
    throw new Error('The Server URL on the supacrm connection must be the address alone, e.g. https://crm.example.com');
  }
  return raw;
}

function authHeaders({ apiKey }: { apiKey: string }): Record<string, string> {
  return { Authorization: `Bearer ${apiKey.trim()}` };
}

function credentials(auth: SupacrmAuthValue): SupacrmCredentials {
  return { apiKey: auth.props.api_key, baseUrl: auth.props.base_url };
}

async function rpc({
  apiKey,
  baseUrl: url,
  method,
  params,
}: SupacrmCredentials & { method: string; params?: Record<string, unknown> }): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest<unknown>({
      method: HttpMethod.POST,
      url: `${baseUrl({ value: url })}/mcp`,
      headers: {
        ...authHeaders({ apiKey }),
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: { jsonrpc: '2.0', id: 1, method, ...(params ? { params } : {}) },
    });
    const envelope = parseEnvelope(response.body);
    if (!isRecord(envelope)) {
      throw new SupacrmError({ message: 'supacrm returned an answer that is not JSON-RPC.' });
    }
    const failure = envelope['error'];
    if (isRecord(failure)) {
      throw new SupacrmError({ message: `supacrm refused the call: ${textOf(failure['message']) ?? 'no details'}` });
    }
    return envelope['result'];
  } catch (error) {
    throw toSupacrmError(error);
  }
}

async function listTools({ apiKey, baseUrl: url }: SupacrmCredentials): Promise<string[]> {
  const result = await rpc({ apiKey, baseUrl: url, method: 'tools/list' });
  const tools = isRecord(result) && Array.isArray(result['tools']) ? result['tools'] : [];
  return tools.flatMap((tool) => (isRecord(tool) && typeof tool['name'] === 'string' ? [tool['name']] : []));
}

async function callTool({
  auth,
  name,
  args,
}: {
  auth: SupacrmAuthValue;
  name: string;
  args: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const result = await rpc({ ...credentials(auth), method: 'tools/call', params: { name, arguments: args } });
  const content = isRecord(result) && Array.isArray(result['content']) ? result['content'] : [];
  const text = content.flatMap((part) => (isRecord(part) && typeof part['text'] === 'string' ? [part['text']] : []))[0];
  const answer = text === undefined ? undefined : tryParseJson(text);
  if (isRecord(result) && result['isError'] === true) {
    throw new SupacrmError({
      code: isRecord(answer) ? textOf(answer['error']) : undefined,
      message: `supacrm wrote nothing: ${(isRecord(answer) ? textOf(answer['message']) : undefined) ?? text ?? 'no details'}`,
      fix: isRecord(answer) ? answer['fix'] : undefined,
    });
  }
  if (!isRecord(answer)) {
    throw new SupacrmError({ message: 'supacrm returned an answer this piece cannot read.' });
  }
  return answer;
}

function parseEnvelope(body: unknown): unknown {
  if (typeof body !== 'string') {
    return body;
  }
  const data = body
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trim());
  return tryParseJson(data.length > 0 ? data[data.length - 1] : body);
}

function toSupacrmError(error: unknown): unknown {
  if (error instanceof SupacrmError) {
    return error;
  }
  const response = isRecord(error) && isRecord(error['response']) ? error['response'] : undefined;
  const status = response?.['status'];
  if (typeof status !== 'number') {
    return error;
  }
  const body = typeof response?.['body'] === 'string' ? tryParseJson(response['body']) : response?.['body'];
  const said = isRecord(body)
    ? textOf(body['message']) ?? textOf(body['error_description']) ?? (isRecord(body['error']) ? textOf(body['error']['message']) : undefined)
    : undefined;
  return new SupacrmError({ status, message: `${STATUS_HINTS[status] ?? `supacrm request failed (HTTP ${status}).`}${said ? ` ${said}` : ''}` });
}

function tryParseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function options(values: string[]): { label: string; value: string }[] {
  return values.map((value) => ({
    label: `${value.charAt(0).toUpperCase()}${value.slice(1)}`.replace(/_/g, ' '),
    value,
  }));
}

const STATUS_HINTS: Record<number, string> = {
  401: 'supacrm does not know this key (HTTP 401). Create a personal key in Settings → Your personal keys and update the connection.',
  403: 'This key can only read the board (HTTP 403). Use a personal key (bk_…), not a read key.',
  404: 'Nothing answers at this address (HTTP 404). Check the Server URL on the connection.',
  429: 'supacrm allows a limited number of calls a minute (HTTP 429). Try again in a minute.',
};

export class SupacrmError extends Error {
  readonly status: number | undefined;
  readonly code: string | undefined;
  readonly fix: unknown;

  constructor({ message, status, code, fix }: { message: string; status?: number; code?: string; fix?: unknown }) {
    super(message);
    this.name = 'SupacrmError';
    this.status = status;
    this.code = code;
    this.fix = fix;
  }
}

export const supacrmClient = {
  DEFAULT_BASE_URL,
  ASK_TOOL,
  LOG_TOOL,
  CHANNELS,
  REMINDER_CHANNELS,
  OUTCOMES,
  baseUrl,
  authHeaders,
  listTools,
  callTool,
  nonEmpty,
  isRecord,
  options,
};

export type SupacrmAuthValue = AppConnectionValueForAuthProperty<typeof supacrmAuth>;

type SupacrmCredentials = { apiKey: string; baseUrl: string | undefined | null };
