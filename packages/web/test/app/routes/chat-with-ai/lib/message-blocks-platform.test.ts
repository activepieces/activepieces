// @vitest-environment jsdom
import { createMemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';

import { buildMessageBlocks } from '@/app/routes/chat-with-ai/lib/message-blocks';
import { ChatUIMessage } from '@/features/chat/lib/chat-types';
import { routeLocation } from '@/lib/route-location';

beforeAll(() => {
  routeLocation.track(
    createMemoryRouter([
      { path: '/platform/*', handle: { shell: 'platform' } },
      { path: '*' },
    ])
  );
});

type Part = ChatUIMessage['parts'][number];

type Args = Record<'id' | 'path' | 'text', string>;

function write({ id, path, text }: Args): Part {
  return {
    type: 'dynamic-tool',
    toolName: 'ap_platform_write',
    toolCallId: id,
    state: 'output-available',
    input: { method: 'DELETE', path },
    output: { content: [{ type: 'text', text }] },
  } as Part;
}

function rowsOf(parts: Part[]) {
  return buildMessageBlocks({
    parts,
    isStreaming: false,
    toolCallMeta: {},
    claimedBuildIds: new Set(),
  }).blocks.filter((b) => b.kind === 'link-row');
}

describe('buildMessageBlocks link rows for platform writes', () => {
  it('shows one row to the exact page after a refusal', () => {
    expect(
      rowsOf([
        write({
          id: 'w1',
          path: '/api/v1/platforms/p1',
          text: 'HTTP 403\n{"message":"This endpoint is not available to MCP tools."}',
        }),
      ])
    ).toEqual([{ kind: 'link-row', route: '/platform/general' }]);
  });

  it('shows one row for three done writes to the same page', () => {
    const done = ['a', 'b', 'c'].map((id) =>
      write({ id, path: `/api/v1/api-keys/${id}`, text: 'HTTP 204\n' })
    );
    expect(rowsOf(done)).toEqual([
      { kind: 'link-row', route: '/platform/api-keys' },
    ]);
  });
});
