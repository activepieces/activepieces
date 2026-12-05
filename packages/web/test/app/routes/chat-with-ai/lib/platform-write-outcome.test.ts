import { describe, expect, it } from 'vitest';

import { platformWriteOutcome } from '@/app/routes/chat-with-ai/lib/platform-write-outcome';
import { AnyToolPart } from '@/features/chat/lib/chat-types';

const SENT = { method: 'POST', path: '/api/v1/projects/p1' };
const DONE = { kind: 'done' };
const STOPPED = { kind: 'stopped' };
const failed = (message?: string) => ({ kind: 'failed', message });
const REFUSAL = 'This endpoint is not available to MCP tools.';

function part(fields: Record<string, unknown>): AnyToolPart {
  return {
    type: 'dynamic-tool',
    toolName: 'ap_platform_write',
    toolCallId: 'tc',
    input: SENT,
    state: 'output-available',
    ...fields,
  } as AnyToolPart;
}

function outcomeOf(text: string) {
  const output = { content: [{ type: 'text', text }] };
  return platformWriteOutcome.of(part({ output }));
}

describe('platformWriteOutcome', () => {
  it.each([
    ['HTTP 200\n{"id":"p1"}', DONE],
    ['HTTP 400\n{"message":"bad name"}\n\nFix the request', failed('bad name')],
    ['HTTP 500\nboom', failed('HTTP 500')],
    ['HTTP 404\n{"code":"NOT_FOUND","params":{}}', failed('NOT_FOUND')],
    ['The user declined "POST /x".', STOPPED],
    [`HTTP 403\n{"message":"${REFUSAL}"}`, { kind: 'refused' }],
    ["⏳ The user hasn't responded", null],
    ['Discovery-only run: not executed', null],
  ])('%s', (text, expected) => {
    expect(outcomeOf(text)).toEqual(expected);
  });

  it('shows no Failed card for MCP input validation, live or saved', () => {
    const input = { method: 'DELETE', path: '/api/v1/projects/p1', body: null };
    const text = 'MCP error -32602: Input validation error: Invalid arguments';
    const output = { content: [{ type: 'text', text }], isError: true };
    expect(platformWriteOutcome.of(part({ input, output }))).toBeNull();
    const saved = JSON.stringify(output);
    expect(platformWriteOutcome.of(part({ input, output: saved }))).toBeNull();
  });

  it.each([
    ['output-error', { errorText: 'timed out' }, 'failed'],
    ['output-denied', {}, 'stopped'],
    ['input-available', {}, undefined],
  ])('state %s', (state, extra, kind) => {
    expect(platformWriteOutcome.of(part({ state, ...extra }))?.kind).toBe(kind);
  });

  it.each([
    {},
    { method: 'DELETE', path: '/projects/abc' },
    { method: 'PATCH', path: '/api/v1/projects/abc' },
  ])(
    'shows no Failed card for an error on a request that never went out: %j',
    (input) => {
      const errored = part({ state: 'output-error', errorText: 'x', input });
      expect(platformWriteOutcome.of(errored)).toBeNull();
    },
  );

  it('shows no Failed card when the tool input failed validation', () => {
    const errorText = 'Invalid input for tool ap_platform_write: title';
    const input = { ...SENT, title: 'Rename project' };
    const errored = part({ state: 'output-error', errorText, input });
    expect(platformWriteOutcome.of(errored)).toBeNull();
  });
});
