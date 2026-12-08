import {
  ADMIN_CHANGE_NOT_SHOWN,
  AdminChangeSummary,
  isObject,
  parseToJsonIfPossible,
} from '@activepieces/core-utils';

import { AnyToolPart } from '@/features/chat/lib/chat-types';

import { adminChangeFormat } from './admin-change-format';

const DECLINED_PREFIX = 'The user declined "';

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
  const firstLine = body.split('\n')[0].trim();
  const json = parseToJsonIfPossible(firstLine);
  if (!isObject(json)) return firstLine || `HTTP ${status}`;
  const params = isObject(json['params']) ? json['params'] : {};
  const found = [json['message'], params['message'], json['code']].find(
    (value) => typeof value === 'string' && value !== '',
  );
  return typeof found === 'string' ? found : `HTTP ${status}`;
}

function of(part: AnyToolPart): PlatformWriteOutcome | null {
  const summary = adminChangeFormat.summaryOf(part);
  const text = textOf(part) ?? '';
  const declined = text.startsWith(DECLINED_PREFIX);
  if (summary === null) {
    return declined || text.includes(ADMIN_CHANGE_NOT_SHOWN)
      ? { kind: 'unshown' }
      : null;
  }
  if (declined) return { kind: 'stopped', summary };
  const http = /^HTTP (\d{3})\n?([\s\S]*)/.exec(text);
  if (http === null) {
    return { kind: 'failed', summary, message: text || undefined };
  }
  const status = Number(http[1]);
  if (status >= 200 && status < 300) return { kind: 'done', summary };
  return {
    kind: 'failed',
    summary,
    message: messageOf({ status, body: http[2] }),
  };
}

export const platformWriteOutcome = { of };

export type PlatformWriteOutcome =
  | ({ summary: AdminChangeSummary } & (
      | { kind: 'done' }
      | { kind: 'failed'; message?: string }
      | { kind: 'stopped' }
    ))
  | { kind: 'unshown' };
