import { describe, expect, it } from 'vitest';

import {
  buildMessageBlocks,
  countFailedReceipts,
  isCardGroupOpenByDefault,
  isLiveThinking,
  OutcomeCardBlock,
} from '@/app/routes/chat-with-ai/lib/message-blocks';
import { ToolCallMeta } from '@/features/chat/lib/chat-store';
import { ChatUIMessage } from '@/features/chat/lib/chat-types';

describe('buildMessageBlocks batch progress', () => {
  it('shows live progress while streaming and pending', () => {
    const { blocks } = build({ state: 'input-available', isStreaming: true });
    expect(blocks.map((b) => b.kind)).toContain('batch-progress');
    expect(blocks.map((b) => b.kind)).not.toContain('card-skeleton');
  });

  it('shows a stopped batch card when the batch errored mid-run while streaming', () => {
    const { blocks } = build({ state: 'output-error', isStreaming: true });
    expect(batchBlock(blocks)?.stopped).toBe(true);
    expect(blocks.map((b) => b.kind)).not.toContain('card-skeleton');
  });

  it('keeps the failed skeleton when a batch errors with no progress at all', () => {
    const { blocks } = build({
      state: 'output-error',
      isStreaming: true,
      withBatchMeta: false,
    });
    expect(blocks.map((b) => b.kind)).not.toContain('batch-progress');
    expect(skeletonPhase(blocks)).toBe('failed');
  });

  it('keeps the failed skeleton when the saved progress is already final', () => {
    const { blocks } = build({
      state: 'output-error',
      isStreaming: false,
      progress: { done: true },
    });
    expect(blocks.map((b) => b.kind)).not.toContain('batch-progress');
    expect(skeletonPhase(blocks)).toBe('failed');
  });

  it('shows a stopped batch card when the stream ended without output', () => {
    const { blocks } = build({ state: 'input-available', isStreaming: false });
    expect(batchBlock(blocks)?.stopped).toBe(true);
    expect(blocks.map((b) => b.kind)).not.toContain('card-skeleton');
  });

  it('does not mark live progress as stopped', () => {
    const { blocks } = build({ state: 'input-available', isStreaming: true });
    expect(batchBlock(blocks)?.stopped).toBe(false);
  });

  it('shows a stopped batch card with its counts after a reload of an interrupted batch', () => {
    const { blocks } = build({ state: 'output-error', isStreaming: false });
    const batch = batchBlock(blocks);
    expect(batch?.stopped).toBe(true);
    expect(batch?.data.completed).toBe(23);
    expect(blocks.map((b) => b.kind)).not.toContain('card-skeleton');
  });

  it('shows no skeleton for a finished stream with no batch history', () => {
    const { blocks } = build({
      state: 'output-error',
      isStreaming: false,
      withBatchMeta: false,
    });
    expect(blocks.map((b) => b.kind)).not.toContain('card-skeleton');
  });
});

describe('countFailedReceipts', () => {
  it('counts only failed action receipts', () => {
    expect(
      countFailedReceipts({
        cards: [
          { kind: 'action-receipt', toolCallId: 'a' },
          { kind: 'action-receipt', toolCallId: 'b' },
          { kind: 'image', toolCallId: 'c' },
        ],
        toolCallMeta: {
          a: receipt('failed'),
          b: receipt('done'),
          c: receipt('failed'),
        },
      }),
    ).toBe(1);
  });

  it('ignores cards without a receipt', () => {
    expect(
      countFailedReceipts({
        cards: [{ kind: 'action-receipt', toolCallId: 'a' }],
        toolCallMeta: {},
      }),
    ).toBe(0);
  });
});

describe('isCardGroupOpenByDefault', () => {
  const cards: OutcomeCardBlock[] = [
    { kind: 'action-receipt', toolCallId: 'a' },
    { kind: 'action-receipt', toolCallId: 'b' },
  ];

  it('opens when any receipt failed', () => {
    expect(
      isCardGroupOpenByDefault({
        cards,
        toolCallMeta: { a: receipt('done'), b: receipt('failed') },
      }),
    ).toBe(true);
  });

  it('opens a mixed group when a receipt failed', () => {
    expect(
      isCardGroupOpenByDefault({
        cards: [
          { kind: 'image', toolCallId: 'i' },
          { kind: 'action-receipt', toolCallId: 'b' },
        ],
        toolCallMeta: { b: receipt('failed') },
      }),
    ).toBe(true);
  });

  it('stays closed when all receipts are done', () => {
    expect(
      isCardGroupOpenByDefault({
        cards,
        toolCallMeta: { a: receipt('done'), b: receipt('done') },
      }),
    ).toBe(false);
  });
});

function build({
  state,
  isStreaming,
  withBatchMeta = true,
  progress = {},
}: {
  state: 'input-available' | 'output-error';
  isStreaming: boolean;
  withBatchMeta?: boolean;
  progress?: { done?: boolean };
}) {
  const parts = [
    {
      type: 'tool-ap_execute_action',
      toolCallId: 't1',
      state,
      input: {
        pieceName: '@activepieces/piece-gmail',
        actionName: 'gmail_send_email',
        items: [{ to: 'a@b.c' }],
      },
      ...(state === 'output-error' ? { errorText: 'boom' } : {}),
    },
  ] as unknown as ChatUIMessage['parts'];
  return buildMessageBlocks({
    parts,
    isStreaming,
    toolCallMeta: (withBatchMeta
      ? {
          t1: {
            batchProgress: {
              label: 'Sending',
              total: 40,
              completed: 23,
              succeeded: 23,
              failed: 0,
              done: false,
              ...progress,
              results: [],
            },
          },
        }
      : {}) as unknown as Record<string, ToolCallMeta>,
    claimedBuildIds: new Set(),
  });
}

function batchBlock(blocks: ReturnType<typeof build>['blocks']) {
  const block = blocks.find((b) => b.kind === 'batch-progress');
  return block?.kind === 'batch-progress' ? block : undefined;
}

function skeletonPhase(blocks: ReturnType<typeof build>['blocks']) {
  const skeleton = blocks.find((b) => b.kind === 'card-skeleton');
  return skeleton?.kind === 'card-skeleton' ? skeleton.phase : undefined;
}

function receipt(status: 'done' | 'failed'): ToolCallMeta {
  return { actionReceipt: { status } } as unknown as ToolCallMeta;
}

describe('isLiveThinking', () => {
  it('shows live thinking while it is the last block of a streaming message', () => {
    expect(
      isLiveThinking({
        blockIndex: 0,
        blockCount: 1,
        isStreaming: true,
        isOpen: false,
      }),
    ).toBe(true);
  });

  it('stays one line once a card sits below it, so the card never moves', () => {
    expect(
      isLiveThinking({
        blockIndex: 0,
        blockCount: 2,
        isStreaming: true,
        isOpen: false,
      }),
    ).toBe(false);
  });

  it('stays hidden when the user opened it or the message is done', () => {
    expect(
      isLiveThinking({
        blockIndex: 0,
        blockCount: 1,
        isStreaming: true,
        isOpen: true,
      }),
    ).toBe(false);
    expect(
      isLiveThinking({
        blockIndex: 0,
        blockCount: 1,
        isStreaming: false,
        isOpen: false,
      }),
    ).toBe(false);
  });
});

describe('buildMessageBlocks approved action', () => {
  const preview = {
    toolCallId: 'mail',
    pieceName: 'email',
    actionName: 'ap_send_email',
    actionDisplayName: 'Send email',
    input: { to: ['ben@northwind.com'] },
    isBatch: false,
  };

  function emailParts(state: 'input-available' | 'output-available') {
    return [
      {
        type: 'tool-ap_send_email',
        toolCallId: 'mail',
        state,
        input: { to: ['ben@northwind.com'] },
        ...(state === 'output-available' ? { output: 'Email sent.' } : {}),
      },
    ] as unknown as ChatUIMessage['parts'];
  }

  it('keeps the approval card in place, working, while the approved action runs', () => {
    const { blocks } = buildMessageBlocks({
      parts: emailParts('input-available'),
      isStreaming: true,
      toolCallMeta: {
        mail: { approvedPreview: preview },
      } as unknown as Record<string, ToolCallMeta>,
      claimedBuildIds: new Set(),
    });
    const cards = blocks.filter((b) => b.kind === 'card-skeleton');
    expect(cards).toHaveLength(1);
    expect(cards[0].kind === 'card-skeleton' && cards[0].preview).toEqual(
      preview,
    );
  });

  it('keeps an approved admin change card in place, working, while the write runs', () => {
    const { blocks } = buildMessageBlocks({
      parts: [
        {
          type: 'tool-ap_platform_write',
          toolCallId: 'mail',
          state: 'input-available',
          input: { method: 'DELETE', path: '/api/v1/api-keys/k1' },
        },
      ] as unknown as ChatUIMessage['parts'],
      isStreaming: true,
      toolCallMeta: {
        mail: { approvedPreview: preview },
      } as unknown as Record<string, ToolCallMeta>,
      claimedBuildIds: new Set(),
    });
    const cards = blocks.filter((b) => b.kind === 'card-skeleton');
    expect(cards).toHaveLength(1);
    expect(cards[0].kind === 'card-skeleton' && cards[0].preview).toEqual(
      preview,
    );
  });

  it('shows the receipt card of an email once it is sent, live or after a reload', () => {
    for (const isStreaming of [true, false]) {
      const { blocks } = buildMessageBlocks({
        parts: emailParts('output-available'),
        isStreaming,
        toolCallMeta: {
          mail: { actionReceipt: { status: 'success' } },
        } as unknown as Record<string, ToolCallMeta>,
        claimedBuildIds: new Set(),
      });
      expect(blocks.map((b) => b.kind)).toContain('action-receipt');
    }
  });
});
