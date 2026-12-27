import { ActionPreviewEvent, agentGateIds } from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

import {
  chatStoreSelectors,
  createChatStore,
} from '@/features/chat/lib/chat-store';
import { ChatUIMessage } from '@/features/chat/lib/chat-types';

vi.mock('@/features/chat/lib/chat-api', () => ({
  chatApi: { approveToolCall: vi.fn(async () => undefined) },
}));

describe('a second approval card on the same browser action', () => {
  it('shows the next card after the first one is answered, and answers it by its own gate id', () => {
    const store = createChatStore();
    const message: ChatUIMessage = {
      id: 'm1',
      role: 'assistant',
      parts: [
        {
          type: 'dynamic-tool',
          toolCallId: 'call-1',
          toolName: 'browser_click',
          state: 'input-available',
          input: {},
        },
      ],
    };
    const preview = (gateId?: string): ActionPreviewEvent => ({
      toolCallId: 'call-1',
      ...(gateId ? { gateId } : {}),
      pieceName: 'browser',
      actionName: 'browser_request_approval',
      actionDisplayName: 'Approve browser action',
      input: {},
      isBatch: false,
    });
    store.setState({
      toolCallMeta: { 'call-1': { actionPreview: preview() } },
    });
    store.getState().approveGate('call-1');
    expect(
      chatStoreSelectors.pendingActionPreview({
        state: store.getState(),
        lastAssistantMessage: message,
      }),
    ).toBeNull();

    const secondGate = agentGateIds.cardGateId({
      toolCallId: 'call-1',
      index: 1,
    });
    store.setState({
      toolCallMeta: { 'call-1': { actionPreview: preview(secondGate) } },
    });
    expect(
      chatStoreSelectors.pendingActionPreview({
        state: store.getState(),
        lastAssistantMessage: message,
      })?.gateId,
    ).toBe(secondGate);
    expect(agentGateIds.toolCallIdOfGate(secondGate)).toBe('call-1');
  });
});
