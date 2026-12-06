import { isObject, parseToJsonIfPossible } from '@activepieces/core-utils';

import { AnyToolPart } from '@/features/chat/lib/chat-types';

const TIMEOUT_PREFIX = "⏳ The user hasn't responded";
const DISCOVERY_PREFIX = 'Discovery-only run:';
const DECLINED_PREFIX = 'The user declined "';
const INVALID_INPUT_PREFIX = 'Invalid input for tool';
const NOT_SENT =
  /^(MCP error -32602|Input validation error|Invalid input for tool)/;
const REFUSAL_PREFIXES = [
  'This endpoint is not available to MCP tools',
  'MCP tools may only send these fields',
];

function textOf(part: AnyToolPart): string | null {
  const output =
    typeof part.output === 'string'
      ? parseToJsonIfPossible(part.output)
      : part.output;
  if (typeof output === 'string') return output;
  if (!isObject(output) || !Array.isArray(output['content'])) return null;
  const first: unknown = output['content'][0];
  return isObject(first) && typeof first['text'] === 'string'
    ? first['text']
    : null;
}

function messageOf({ status, body }: { status: number; body: string }) {
  const json = parseToJsonIfPossible(body.split('\n')[0]);
  if (!isObject(json)) return `HTTP ${status}`;
  const params = isObject(json['params']) ? json['params'] : {};
  const found = [json['message'], params['message'], json['code']].find(
    (value) => typeof value === 'string' && value !== '',
  );
  return typeof found === 'string' ? found : `HTTP ${status}`;
}

function wasSent(part: AnyToolPart): boolean {
  if (part.errorText?.startsWith(INVALID_INPUT_PREFIX)) return false;
  const input: Record<string, unknown> = isObject(part.input) ? part.input : {};
  return (
    /^(POST|DELETE)$/i.test(String(input['method'])) &&
    String(input['path']).startsWith('/api/v1/')
  );
}

function of(part: AnyToolPart): PlatformWriteOutcome | null {
  if (part.state === 'input-streaming' || part.state === 'input-available') {
    return null;
  }
  if (part.state === 'output-denied') return { kind: 'stopped' };
  if (part.state === 'output-error') {
    return wasSent(part) ? { kind: 'failed', message: part.errorText } : null;
  }
  const text = textOf(part);
  if (text === null) return { kind: 'failed' };
  if (text.startsWith(TIMEOUT_PREFIX) || text.startsWith(DISCOVERY_PREFIX)) {
    return null;
  }
  if (text.startsWith(DECLINED_PREFIX)) return { kind: 'stopped' };
  if (NOT_SENT.test(text)) return null;
  const http = /^HTTP (\d{3})\n?([\s\S]*)/.exec(text);
  if (http === null) return { kind: 'failed', message: text };
  const status = Number(http[1]);
  if (status >= 200 && status < 300) return { kind: 'done' };
  const message = messageOf({ status, body: http[2] });
  if (status === 403 && REFUSAL_PREFIXES.some((p) => message.startsWith(p))) {
    return { kind: 'refused' };
  }
  return { kind: 'failed', message };
}

export const platformWriteOutcome = { of };

export type PlatformWriteOutcome =
  | { kind: 'done' }
  | { kind: 'failed'; message?: string }
  | { kind: 'stopped' }
  | { kind: 'refused' };

export type PlatformWriteCardOutcome = Exclude<
  PlatformWriteOutcome,
  { kind: 'refused' }
>;
