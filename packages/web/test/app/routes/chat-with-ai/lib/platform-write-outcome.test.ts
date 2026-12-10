import {
  ADMIN_CHANGE_NOT_SHOWN,
  AdminChangeSummary,
} from '@activepieces/core-utils';
import { describe, expect, it } from 'vitest';

import { platformWriteOutcome } from '@/app/routes/chat-with-ai/lib/platform-write-outcome';
import { AnyToolPart } from '@/features/chat/lib/chat-types';

const SUMMARY: AdminChangeSummary = {
  v: 1,
  risk: 'destructive',
  headline: { key: 'Delete the {tier} tier', params: { tier: '⚡ Fast' } },
  done: { key: 'Deleted the {tier} tier', params: { tier: '⚡ Fast' } },
  verb: { key: 'Delete' },
  consequences: [],
  warning: false,
  groups: [],
  page: '/platform/ai/tiers',
};

function outcomeOf(
  text: string,
  meta: unknown = { adminChange: SUMMARY },
  input: unknown = {},
) {
  const output = { content: [{ type: 'text', text }], _meta: meta };
  return platformWriteOutcome.of({
    type: 'dynamic-tool',
    toolName: 'ap_platform_write',
    toolCallId: 'tc',
    input,
    state: 'output-available',
    output: JSON.stringify(output),
  } as AnyToolPart);
}

describe('platformWriteOutcome', () => {
  it.each([
    ['HTTP 200\n{"id":"p1"}', 'done', undefined],
    ['HTTP 400\n{"message":"bad name"}', 'failed', 'bad name'],
    [
      'HTTP 409\n{"message":"This changed since you were asked. Ask again."}',
      'failed',
      'This changed since you were asked. Ask again.',
    ],
    ['The user declined "Delete the ⚡ Fast tier".', 'stopped', undefined],
  ])('%s', (text, kind, message) => {
    const outcome = outcomeOf(text);
    expect(outcome?.kind).toBe(kind);
    expect(outcome && 'message' in outcome ? outcome.message : undefined).toBe(
      message,
    );
  });

  it('shows no card for a refused write, which carries no summary', () => {
    expect(
      outcomeOf('HTTP 400\n{"message":"Nothing would change"}', {}),
    ).toBeNull();
  });

  it('names the page for a write the server keeps for Platform Admin', () => {
    const refusal = JSON.stringify({
      message:
        'This endpoint is not available to MCP tools. Do not retry it: tell the user to do this in Platform Admin themselves.',
    });
    expect(
      outcomeOf(`HTTP 403\n${refusal}`, {}, { path: '/api/v1/users/u1' }),
    ).toEqual({ kind: 'refused', page: '/platform/users' });
  });

  it('shows the blocked row with the server reason, never the raw message', () => {
    const inUse = JSON.stringify({
      code: 'ADMIN_CHANGE_REFUSED',
      message:
        'Cannot delete this piece because it is still used by the flow "Daily sync".',
      blocked: {
        key: 'Used by {count, plural, =1 {1 flow} other {# flows}}',
        params: { count: 1 },
      },
    });
    expect(
      outcomeOf(`HTTP 409\n${inUse}`, {}, { path: '/api/v1/pieces/p1' }),
    ).toEqual({
      kind: 'blocked',
      reason: {
        key: 'Used by {count, plural, =1 {1 flow} other {# flows}}',
        params: { count: 1 },
      },
    });
  });

  it('leaves a validation error the AI can fix to the AI, with no blocked row', () => {
    const taken = JSON.stringify({
      code: 'VALIDATION',
      params: { message: 'A tier with this name already exists' },
    });
    expect(
      outcomeOf(
        `HTTP 409\n${taken}\n\nChange the request to fix this and retry once.`,
        {},
        { path: '/api/v1/platform-model-tiers/t1' },
      ),
    ).toBeNull();
  });

  it('refreshes only after a write that went through, with or without a summary', () => {
    const output = (text: string) => ({ content: [{ type: 'text', text }] });
    expect(platformWriteOutcome.succeeded(output('HTTP 204\n'))).toBe(true);
    expect(platformWriteOutcome.succeeded(output('HTTP 403\n{}'))).toBe(false);
    expect(
      platformWriteOutcome.succeeded(output('The user declined "x".')),
    ).toBe(false);
  });

  it('says so when the server declined a write the card could not show', () => {
    expect(
      outcomeOf('The user declined "POST /api/v1/platforms/p1".', {}),
    ).toEqual({ kind: 'unshown' });
  });

  it('shows the calm not-shown row when the change could not be shown', () => {
    expect(
      outcomeOf(
        `HTTP 503\n${JSON.stringify({
          message: `${ADMIN_CHANGE_NOT_SHOWN}: preparing the approval card failed.`,
        })}`,
        {},
      ),
    ).toEqual({ kind: 'unshown' });
  });

  it('shows no card when the summary is malformed', () => {
    expect(outcomeOf('HTTP 200\n{}', { adminChange: { v: 2 } })).toBeNull();
  });
});
