import {
  ADMIN_CHANGE_NOT_SHOWN,
  AdminChangeSummary,
  AdminChangeText,
  isObject,
  parseToJsonIfPossible,
} from '@activepieces/core-utils';

import { AnyToolPart } from '@/features/chat/lib/chat-types';
import { platformApiPages } from '@/features/chat/lib/platform-api-pages';

import { adminChangeFormat } from './admin-change-format';

const DECLINED_PREFIX = 'The user declined "';
const REFUSAL_PREFIXES = [
  'This endpoint is not available to MCP tools',
  'MCP tools may only send these fields',
  "This change can't be shown to the user for approval",
];

function textOf(raw: unknown): string | null {
  const output = typeof raw === 'string' ? parseToJsonIfPossible(raw) : raw;
  if (typeof output === 'string') return output;
  if (!isObject(output) || !Array.isArray(output['content'])) return null;
  const first: unknown = output['content'][0];
  return isObject(first) && typeof first['text'] === 'string'
    ? first['text']
    : null;
}

function jsonOf(body: string): unknown {
  return parseToJsonIfPossible(body.split('\n')[0].trim());
}

function blockedReasonOf(body: string): AdminChangeText | null {
  const json = jsonOf(body);
  const reason = AdminChangeText.safeParse(isObject(json) && json['blocked']);
  return reason.success ? reason.data : null;
}

function messageOf({ status, body }: { status: number; body: string }) {
  const firstLine = body.split('\n')[0].trim();
  const json = jsonOf(body);
  if (!isObject(json)) return firstLine || `HTTP ${status}`;
  const params = isObject(json['params']) ? json['params'] : {};
  const found = [json['message'], params['message'], json['code']].find(
    (value) => typeof value === 'string' && value !== '',
  );
  return typeof found === 'string' ? found : `HTTP ${status}`;
}

function httpOf(output: unknown) {
  const http = /^HTTP (\d{3})\n?([\s\S]*)/.exec(textOf(output) ?? '');
  return http === null ? null : { status: Number(http[1]), body: http[2] };
}

function succeeded(output: unknown): boolean {
  const status = httpOf(output)?.status ?? 0;
  return status >= 200 && status < 300;
}

function pageOf(part: AnyToolPart): string | null {
  return platformApiPages.of(
    isObject(part.input) ? part.input['path'] : undefined,
  );
}

function of(part: AnyToolPart): PlatformWriteOutcome | null {
  const http = httpOf(part.output);
  const message = http && messageOf(http);
  if (
    http?.status === 403 &&
    REFUSAL_PREFIXES.some((p) => message?.startsWith(p))
  ) {
    return { kind: 'refused', page: pageOf(part) };
  }
  const summary = adminChangeFormat.summaryOf(part);
  const text = textOf(part.output) ?? '';
  const declined = text.startsWith(DECLINED_PREFIX);
  if (summary === null) {
    if (declined || text.includes(ADMIN_CHANGE_NOT_SHOWN)) {
      return { kind: 'unshown' };
    }
    const reason = http && blockedReasonOf(http.body);
    return reason ? { kind: 'blocked', reason } : null;
  }
  if (declined) return { kind: 'stopped', summary };
  if (http === null) {
    return { kind: 'failed', summary, message: text || undefined };
  }
  if (succeeded(part.output)) return { kind: 'done', summary };
  return { kind: 'failed', summary, message: message ?? undefined };
}

export const platformWriteOutcome = { of, succeeded };

export type PlatformWriteOutcome =
  | ({ summary: AdminChangeSummary } & (
      | { kind: 'done' }
      | { kind: 'failed'; message?: string }
      | { kind: 'stopped' }
    ))
  | { kind: 'refused'; page: string | null }
  | { kind: 'blocked'; reason: AdminChangeText }
  | { kind: 'unshown' };
