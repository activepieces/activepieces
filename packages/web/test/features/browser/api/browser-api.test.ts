import { agentGateIds } from '@activepieces/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const posts: string[] = [];

vi.mock('@/lib/api', () => ({
  api: {
    post: (url: string) => {
      posts.push(url);
      return Promise.resolve(undefined);
    },
  },
}));

import { browserApi } from '@/features/browser/api/browser-api';

beforeEach(() => {
  posts.length = 0;
});

describe('answering a flow-run browser gate', () => {
  it('keeps the card suffix of a later write card in the request path', async () => {
    const gateId = agentGateIds.cardGateId({
      toolCallId: 'call_abc',
      index: 1,
    });

    await browserApi.answerFlowRunGate({
      flowRunId: 'run_1',
      gateId,
      approved: true,
    });

    const sent = new URL(posts[0], 'https://app.example.com');
    expect(sent.hash).toBe('');
    expect(sent.pathname).toBe(
      '/v1/agents/flow-runs/run_1/browser/gates/call_abc%23card-1',
    );
    expect(decodeURIComponent(sent.pathname.split('/').at(-1) ?? '')).toBe(
      gateId,
    );
  });
});
