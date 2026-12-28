const QUERY_URL = 'https://denser.ai/api/query';
const CONVERSATIONS_URL = 'https://denser.ai/api/v2/conversations/api';
const QUERY_TIMEOUT_MS = 120000;
const LIST_TIMEOUT_MS = 30000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function compact(input: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined && value !== null && value !== '') {
      result[key] = value;
    }
  }
  return result;
}

function vendorMessage(body: unknown): string | undefined {
  if (typeof body === 'string') {
    return body.trim().length > 0 ? body.trim().slice(0, 500) : undefined;
  }
  if (!isRecord(body)) {
    return undefined;
  }
  if (isRecord(body['error'])) {
    const code = asString(body['error']['code']);
    const message = asString(body['error']['message']);
    return [code, message].filter(Boolean).join(': ') || undefined;
  }
  const message = body['message'];
  if (Array.isArray(message)) {
    const joined = message.filter((m) => typeof m === 'string').join('; ');
    return joined.length > 0 ? joined : undefined;
  }
  return asString(message) ?? asString(body['error']);
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return text;
  }
}

function statusMessage({ status, operation }: { status: number; operation: string }): string {
  switch (status) {
    case 400:
      return `Denser.ai ${operation} failed (400): the request was rejected, check the fields you sent`;
    case 401:
      return `Denser.ai ${operation} failed (401): the API key is invalid or was regenerated, update the connection`;
    case 403:
      return `Denser.ai ${operation} failed (403): the API channel is turned off for this agent, turn it on in Denser.ai under the agent's Channels → API`;
    case 404:
      return `Denser.ai ${operation} failed (404): the chatbot or conversation was not found`;
    case 429:
      return `Denser.ai ${operation} failed (429): rate limit or plan query quota exceeded, try again later`;
    case 500:
      return `Denser.ai ${operation} failed (500): Denser.ai had an internal error, try again later`;
    default:
      return `Denser.ai ${operation} failed (${status})`;
  }
}

function buildHttpError({ status, body, operation }: { status: number; body: unknown; operation: string }): DenserAiError {
  const detail = vendorMessage(body);
  const base = statusMessage({ status, operation });
  return new DenserAiError({
    message: detail ? `${base}: ${detail}` : base,
    status,
    responseBody: body,
  });
}

async function send({
  url,
  headers,
  body,
  timeoutMs,
  operation,
  mayHaveApplied,
}: {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  timeoutMs: number;
  operation: string;
  mayHaveApplied: boolean;
}): Promise<unknown> {
  let response: Response;
  let parsed: unknown;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    parsed = await readBody(response);
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    const reason = timedOut ? `timed out after ${timeoutMs / 1000}s` : 'could not reach Denser.ai';
    const suffix = mayHaveApplied
      ? ' Denser.ai query may still have been processed (and a query consumed).'
      : '';
    throw new DenserAiError({ message: `Denser.ai ${operation} ${reason}.${suffix}` });
  }
  if (!response.ok) {
    throw buildHttpError({ status: response.status, body: parsed, operation });
  }
  return parsed;
}

function toPassages(value: unknown): DenserAiPassage[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(isRecord).map((p) => ({
    source: asString(p['source']) ?? null,
    text: asString(p['text']) ?? null,
    score: typeof p['score'] === 'number' ? p['score'] : null,
  }));
}

async function queryRaw({
  auth,
  question,
  conversationId,
  userId,
  prompt,
  model,
  citation,
  context,
}: DenserAiQueryParams): Promise<Record<string, unknown>> {
  const body = await send({
    url: QUERY_URL,
    headers: {},
    body: compact({
      question,
      chatbotId: auth.chatbotId.trim(),
      key: auth.apiKey.trim(),
      conversationId,
      userId,
      prompt,
      model,
      citation,
      context: context && context.length > 0 ? context : undefined,
    }),
    timeoutMs: QUERY_TIMEOUT_MS,
    operation: 'query',
    mayHaveApplied: true,
  });
  if (!isRecord(body)) {
    throw new DenserAiError({ message: 'Denser.ai query failed: unexpected response from Denser.ai', responseBody: body });
  }
  const statusCode = asString(body['statusCode']) ?? (typeof body['statusCode'] === 'number' ? String(body['statusCode']) : undefined);
  if (statusCode !== undefined && statusCode !== '200') {
    const detail = vendorMessage(body) ?? (statusCode === '404' ? 'chatbot or conversation not found' : statusCode === '429' ? 'plan query quota exceeded' : 'unknown error');
    throw new DenserAiError({
      message: `Denser.ai query failed (${statusCode}): ${detail}`,
      status: Number(statusCode),
      responseBody: body,
    });
  }
  return body;
}

async function query(params: DenserAiQueryParams): Promise<DenserAiQueryResult> {
  const body = await queryRaw(params);
  const statusCode = asString(body['statusCode']) ?? (typeof body['statusCode'] === 'number' ? String(body['statusCode']) : undefined);
  return {
    statusCode: statusCode ?? '200',
    answer: asString(body['answer']) ?? '',
    passages: toPassages(body['passages']),
    conversationId: asString(body['conversationId']) ?? null,
    messageId: asString(body['messageId']) ?? null,
  };
}

function toMessage(value: Record<string, unknown>): DenserAiMessage {
  return {
    id: asString(value['id']) ?? null,
    role: asString(value['role']) ?? null,
    content: asString(value['content']) ?? null,
    createdAt: asString(value['createdAt']) ?? null,
    userFeedback: value['userFeedback'] ?? null,
  };
}

function toLastMessage({
  last,
  messages,
}: {
  last: unknown;
  messages: DenserAiMessage[];
}): DenserAiConversation['lastMessage'] {
  if (isRecord(last)) {
    return {
      content: asString(last['content']) ?? null,
      role: asString(last['role']) ?? null,
      createdAt: asString(last['createdAt']) ?? null,
    };
  }
  const newest = messages.at(-1);
  return newest ? { content: newest.content, role: newest.role, createdAt: newest.createdAt } : null;
}

function toConversation(value: Record<string, unknown>): DenserAiConversation {
  const last = value['lastMessage'];
  const messages = value['messages'];
  const parsedMessages = Array.isArray(messages) ? messages.filter(isRecord).map(toMessage) : [];
  return {
    id: asString(value['id']) ?? String(value['id'] ?? ''),
    title: asString(value['title']) ?? null,
    status: asString(value['status']) ?? null,
    clientType: asString(value['clientType']) ?? null,
    userId: asString(value['userId']) ?? null,
    currentAgent: asString(value['currentAgent']) ?? null,
    createdAt: asString(value['createdAt']) ?? null,
    updatedAt: asString(value['updatedAt']) ?? null,
    lastMessage: toLastMessage({ last, messages: parsedMessages }),
    messages: parsedMessages,
  };
}

async function listConversations({
  auth,
  filters,
  withLastMessage = true,
}: {
  auth: DenserAiAuthValue;
  filters: DenserAiListFilters;
  withLastMessage?: boolean;
}): Promise<DenserAiListResult> {
  const body = await send({
    url: CONVERSATIONS_URL,
    headers: { 'x-api-key': auth.apiKey.trim() },
    body: compact({ chatbotId: auth.chatbotId.trim(), ...filters, includeMessages: withLastMessage || filters.includeMessages === true }),
    timeoutMs: LIST_TIMEOUT_MS,
    operation: 'list conversations',
    mayHaveApplied: false,
  });
  if (!isRecord(body) || body['success'] === false || !isRecord(body['data'])) {
    const detail = isRecord(body) ? vendorMessage(body) : undefined;
    throw new DenserAiError({
      message: `Denser.ai list conversations failed${detail ? `: ${detail}` : ': unexpected response from Denser.ai'}`,
      responseBody: body,
    });
  }
  const data = body['data'];
  const conversations = Array.isArray(data['conversations'])
    ? data['conversations']
        .filter(isRecord)
        .map(toConversation)
        .map((conversation) => (filters.includeMessages === true ? conversation : { ...conversation, messages: [] }))
    : [];
  const pagination = isRecord(data['pagination']) ? data['pagination'] : {};
  return {
    conversations,
    next_cursor: asString(pagination['nextCursor']) ?? null,
    has_more: pagination['hasMore'] === true,
  };
}

class DenserAiError extends Error {
  readonly status?: number;
  readonly responseBody?: unknown;
  constructor({ message, status, responseBody }: { message: string; status?: number; responseBody?: unknown }) {
    super(message);
    this.name = 'DenserAiError';
    this.status = status;
    this.responseBody = responseBody;
  }
}

export const denserAiClient = { query, queryRaw, listConversations };

export { DenserAiError };

export type DenserAiAuthValue = { chatbotId: string; apiKey: string };

export type DenserAiPassage = { source: string | null; text: string | null; score: number | null };

export type DenserAiQueryResult = {
  statusCode: string;
  answer: string;
  passages: DenserAiPassage[];
  conversationId: string | null;
  messageId: string | null;
};

export type DenserAiMessage = {
  id: string | null;
  role: string | null;
  content: string | null;
  createdAt: string | null;
  userFeedback: unknown;
};

export type DenserAiConversation = {
  id: string;
  title: string | null;
  status: string | null;
  clientType: string | null;
  userId: string | null;
  currentAgent: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  lastMessage: { content: string | null; role: string | null; createdAt: string | null } | null;
  messages: DenserAiMessage[];
};

export type DenserAiListFilters = {
  userId?: string;
  status?: string;
  clientType?: string;
  createdAfter?: string;
  createdBefore?: string;
  titleSearch?: string;
  sortBy?: string;
  sortOrder?: string;
  includeMessages?: boolean;
  includeMetadata?: boolean;
  limit?: number;
  cursor?: string;
};

export type DenserAiListResult = {
  conversations: DenserAiConversation[];
  next_cursor: string | null;
  has_more: boolean;
};

export type DenserAiQueryParams = {
  auth: DenserAiAuthValue;
  question: string;
  conversationId?: string;
  userId?: string;
  prompt?: string;
  model?: string;
  citation?: boolean;
  context?: DenserAiContextMessage[];
};

export type DenserAiContextMessage = { role: 'user' | 'assistant'; content: string };
