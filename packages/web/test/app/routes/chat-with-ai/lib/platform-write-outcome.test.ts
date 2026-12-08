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

function outcomeOf(text: string, meta: unknown = { adminChange: SUMMARY }) {
  const output = { content: [{ type: 'text', text }], _meta: meta };
  return platformWriteOutcome.of({
    type: 'dynamic-tool',
    toolName: 'ap_platform_write',
    toolCallId: 'tc',
    input: {},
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
