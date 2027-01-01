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

import { chatApi } from '@/features/chat/lib/chat-api';

beforeEach(() => {
  posts.length = 0;
});

describe('answering a chat approval gate', () => {
  it('keeps the card suffix of a later write card in the request path', async () => {
    const gateId = agentGateIds.cardGateId({
      toolCallId: 'call_abc',
      index: 1,
    });

    await chatApi.approveToolCall({ gateId, approved: true });

    const sent = new URL(posts[0], 'https://app.example.com');
    expect(sent.hash).toBe('');
    expect(sent.pathname).toBe('/v1/agents/tool-approvals/call_abc%23card-1');
  });

  it('leaves a plain tool call id unchanged', async () => {
    await chatApi.approveToolCall({ gateId: 'call_abc', approved: false });

    expect(posts).toEqual(['/v1/agents/tool-approvals/call_abc']);
  });
});
