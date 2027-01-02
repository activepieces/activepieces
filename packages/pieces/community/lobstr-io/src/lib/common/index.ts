import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';
import { InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { randomUUID } from 'crypto';

const API_URL = 'https://api.lobstr.io';
const STORE_URL = 'https://www.lobstr.io/store';
const USER_AGENT = 'activepieces-piece-lobstr-io';
const MAX_WAIT_SECONDS = 60;
const MAX_ATTEMPTS = 6;
const COMMON_WORDS = new Set([
  'the', 'of', 'on', 'in', 'for', 'and', 'an', 'to', 'with', 'from', 'by', 'at', 'or', 'its', 'it', 'what', 'get',
  'all', 'my', 'me', 'find', 'want', 'need', 'data', 'list', 'one', 'page', 'you', 'your', 'about', 'they', 'their',
  'them', 'http', 'https', 'www', 'com', 'fr', 'sale',
]);

export const lobstrIoApi = {
  API_URL,
  call,
  getCatalog,
  getContract,
  rankOperations,
  operationLabel,
  describeOperation,
  recordPaths,
  splitOperationId,
  optionProps,
  optionValues,
  fieldList,
  parseJsonObject,
  nextCall,
};

async function call<T>({ apiKey, method, path, body }: CallParams): Promise<T> {
  const idempotencyKey = path === '/v2/run' ? randomUUID() : undefined;
  return send<T>({ apiKey, method, path, body, idempotencyKey, attempt: 1 });
}

async function getCatalog(): Promise<CatalogOperation[]> {
  const list = await call<CatalogList>({ method: HttpMethod.GET, path: '/v2/catalog' });
  return (list.data ?? []).filter((operation) => Boolean(operation?.id));
}

async function getContract({ operationId }: { operationId: string }): Promise<OperationContract> {
  return call<OperationContract>({ method: HttpMethod.GET, path: `/v2/catalog/${operationId}` });
}

function rankOperations({ operations, query }: { operations: CatalogOperation[]; query: string }): CatalogOperation[] {
  const asked = wordsOf(query);
  if (!asked.size) {
    return operations;
  }
  const texts = new Map(operations.map((operation) => [operation.id, weightedWords(operation)]));
  const rarity = new Map(
    [...asked]
      .map((word): [string, number] => {
        const carriers = operations.filter((operation) =>
          (texts.get(operation.id) ?? []).some(({ found }) => found.has(word)),
        ).length;
        return [word, carriers ? Math.log(1 + operations.length / carriers) : 0];
      })
      .filter(([, weight]) => weight > 0),
  );
  return operations
    .map((operation) => ({ operation, score: scoreOf({ said: texts.get(operation.id) ?? [], rarity }) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ operation }) => operation);
}

function operationLabel({ operation }: { operation: CatalogOperation }): string {
  const site = operation.site?.title ?? operation.source;
  const price = creditsText({ credits: operation.price?.credits_per_call });
  return [`${site}: ${operation.title ?? operation.id}`, price].filter(Boolean).join(' · ');
}

function describeOperation({ operationId, contract }: { operationId: string; contract: OperationContract }) {
  return {
    id: operationId,
    title: contract.title ?? null,
    summary: contract.summary ?? null,
    use_when: contract.use_when ?? null,
    credits_per_call: contract.price?.credits_per_call ?? null,
    page_size: contract.pagination?.page_size ?? null,
    options: contract.input ?? null,
    record_fields: recordPaths({ record: contract.record }).map(({ path }) => path),
    url: `${STORE_URL}/${operationId}`,
  };
}

function recordPaths({ record, prefix = '', depth = 0 }: { record?: JsonSchema; prefix?: string; depth?: number }): RecordPath[] {
  return Object.entries(record?.properties ?? {}).flatMap(([key, schema]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    const children = depth < 2 && schema.properties ? recordPaths({ record: schema, prefix: path, depth: depth + 1 }) : [];
    return [{ path, description: schema.description ?? '' }, ...children];
  });
}

function splitOperationId({ operationId }: { operationId: string }): { source: string; operation: string } | null {
  const match = /^([a-z0-9_]+)\/([a-z0-9_]+\/[a-z0-9_]+)$/.exec(operationId.trim());
  return match ? { source: match[1], operation: match[2] } : null;
}

function optionProps({ input }: { input?: JsonSchema }): InputPropertyMap {
  const required = new Set(input?.required ?? []);
  return Object.fromEntries(
    Object.entries(input?.properties ?? {})
      .filter(([name]) => name !== 'cursor')
      .map(([name, schema]) => [name, optionProp({ name, schema, required: required.has(name) })]),
  );
}

function optionValues({ values }: { values: Record<string, unknown> }): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([name, value]): [string, unknown] => [name, typeof value === 'string' && /^\s*[[{]/.test(value) ? safeJson({ text: value }) ?? value : value])
      .filter(([, value]) => !isEmptyValue({ value })),
  );
}

function isEmptyValue({ value }: { value: unknown }): boolean {
  if (value === undefined || value === null) {
    return true;
  }
  if (typeof value === 'string') {
    return value.trim() === '';
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  return isRecord(value) && Object.keys(value).length === 0;
}

function nextCall({ next }: { next: RunCall | null | undefined }): NextCall | null {
  if (!next) {
    return null;
  }
  return {
    operation: `${next.source}/${next.operation}`,
    options: next.options,
    fields: next.fields?.join(',') ?? null,
    limit: next.limit ?? null,
  };
}

function fieldList({ fields }: { fields: unknown }): string[] | undefined {
  const list = Array.isArray(fields)
    ? fields.map((field) => String(field))
    : typeof fields === 'string'
      ? fields.split(',')
      : [];
  const cleaned = list.map((field) => field.trim()).filter(Boolean);
  return cleaned.length ? cleaned : undefined;
}

function parseJsonObject({ value, name }: { value: unknown; name: string }): Record<string, unknown> {
  const parsed = typeof value === 'string' ? parseJsonValue({ name, text: value }) : value;
  if (parsed === undefined || parsed === null || parsed === '') {
    return {};
  }
  if (!isRecord(parsed)) {
    throw new Error(`${name} must be one JSON object, e.g. {"query": "restaurants in Austin"}`);
  }
  return parsed;
}

async function send<T>({ apiKey, method, path, body, idempotencyKey, attempt }: SendParams): Promise<T> {
  try {
    const response = await httpClient.sendRequest<T>({
      method,
      url: `${API_URL}${path}`,
      headers: {
        'User-Agent': USER_AGENT,
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    const status = error.response.status;
    const apiError = apiErrorOf({ body: error.response.body });
    const waitSeconds = retryWait({ status, apiError, attempt });
    if (waitSeconds === null) {
      throw new Error(errorMessage({ status, apiError }));
    }
    await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
    return send<T>({ apiKey, method, path, body, idempotencyKey, attempt: attempt + 1 });
  }
}

function apiErrorOf({ body }: { body: unknown }): ApiError {
  const parsed = typeof body === 'string' ? safeJson({ text: body }) : body;
  const error = isRecord(parsed) && isRecord(parsed['error']) ? parsed['error'] : {};
  return {
    code: stringOrUndefined(error['code']),
    message: stringOrUndefined(error['message']),
    param: stringOrUndefined(error['param']),
    doc_url: stringOrUndefined(error['doc_url']),
    request_id: stringOrUndefined(error['request_id']),
    retryable: error['retryable'] === true,
    retry_after: typeof error['retry_after'] === 'number' ? error['retry_after'] : undefined,
  };
}

function retryWait({ status, apiError, attempt }: { status: number; apiError: ApiError; attempt: number }): number | null {
  const inFlight = status === 409 && apiError.code === 'idempotency_in_flight';
  const atLimit = status === 429 && apiError.retry_after !== undefined;
  const retry = inFlight || atLimit || apiError.retryable || status >= 500;
  const waitSeconds = apiError.retry_after ?? (inFlight ? 2 : Math.min(8, 2 ** attempt / 2));
  if (!retry || attempt >= MAX_ATTEMPTS || waitSeconds > MAX_WAIT_SECONDS) {
    return null;
  }
  return waitSeconds;
}

function errorMessage({ status, apiError }: { status: number; apiError: ApiError }): string {
  return [
    apiError.message ?? `lobstr.io answered with HTTP status ${status}.`,
    apiError.param ? `Option: ${apiError.param}.` : '',
    apiError.doc_url ? `See ${apiError.doc_url}` : '',
    apiError.request_id ? `(request ${apiError.request_id})` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function optionProp({ name, schema, required }: { name: string; schema: JsonSchema; required: boolean }) {
  const type = Array.isArray(schema.type) ? schema.type.find((t) => t !== 'null') : schema.type;
  const displayName = name.replace(/_/g, ' ').replace(/^./, (first) => first.toUpperCase());
  const description = schema.description;
  if (schema.enum) {
    return Property.StaticDropdown({
      displayName,
      description,
      required,
      defaultValue: schema.default,
      options: { options: schema.enum.map((value) => ({ label: String(value), value })) },
    });
  }
  if (type === 'integer' || type === 'number') {
    return Property.Number({
      displayName,
      description,
      required,
      defaultValue: typeof schema.default === 'number' ? schema.default : undefined,
    });
  }
  if (type === 'boolean') {
    return Property.Checkbox({
      displayName,
      description,
      required,
      defaultValue: typeof schema.default === 'boolean' ? schema.default : undefined,
    });
  }
  if (type === 'object' || type === 'array') {
    return Property.Json({ displayName, description, required });
  }
  return Property.ShortText({
    displayName,
    description,
    required,
    defaultValue: typeof schema.default === 'string' ? schema.default : undefined,
  });
}

function weightedWords(operation: CatalogOperation): WeightedWords[] {
  const name = `${operation.id.replace(/[_/]/g, ' ')} ${operation.title ?? ''} ${operation.site?.title ?? ''} ${operation.site?.domain ?? ''}`;
  return [
    { weight: 3, found: wordsOf(name) },
    { weight: 2, found: wordsOf(`${operation.summary ?? ''} ${(operation.categories ?? []).join(' ')}`) },
    { weight: 1, found: wordsOf(operation.use_when ?? '') },
  ];
}

function scoreOf({ said, rarity }: { said: WeightedWords[]; rarity: Map<string, number> }): number {
  return [...rarity].reduce((total, [word, weight]) => {
    const best = said.reduce((max, { weight: where, found }) => (found.has(word) && where > max ? where : max), 0);
    return total + best * weight;
  }, 0);
}

function wordsOf(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
      .map((word) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word))
      .filter((word) => word.length > 1 && !COMMON_WORDS.has(word)),
  );
}

function creditsText({ credits }: { credits?: number }): string {
  if (credits === undefined) {
    return '';
  }
  return `${credits} ${credits === 1 ? 'credit' : 'credits'} a call`;
}

function parseJsonValue({ name, text }: { name: string; text: string }): unknown {
  const parsed = safeJson({ text });
  if (parsed === undefined) {
    throw new Error(`${name} is not valid JSON`);
  }
  return parsed;
}

function safeJson({ text }: { text: string }): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

type CallParams = {
  apiKey?: string;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
};

type SendParams = CallParams & {
  idempotencyKey?: string;
  attempt: number;
};

type ApiError = {
  code?: string;
  message?: string;
  param?: string;
  doc_url?: string;
  request_id?: string;
  retryable: boolean;
  retry_after?: number;
};

type WeightedWords = {
  weight: number;
  found: Set<string>;
};

type RecordPath = {
  path: string;
  description: string;
};

type CatalogList = {
  data?: CatalogOperation[];
};

export type JsonSchema = {
  type?: string | string[];
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: Array<string | number | boolean>;
  default?: unknown;
};

export type CatalogOperation = {
  id: string;
  source: string;
  operation: string;
  site?: { title?: string; domain?: string };
  title?: string;
  summary?: string;
  use_when?: string;
  categories?: string[];
  price?: { credits_per_call?: number };
};

export type OperationContract = Omit<CatalogOperation, 'id'> & {
  input?: JsonSchema;
  record?: JsonSchema;
  pagination?: { page_size?: number };
};

export type RunCall = {
  source: string;
  operation: string;
  options: Record<string, unknown>;
  fields?: string[];
  limit?: number;
};

export type NextCall = {
  operation: string;
  options: Record<string, unknown>;
  fields: string | null;
  limit: number | null;
};

export type RunAnswer = {
  count?: number;
  has_more?: boolean;
  next?: RunCall | null;
  next_error?: unknown;
  cost?: { credits?: number };
  balance?: { credits?: number };
  results?: Record<string, unknown>[];
};
