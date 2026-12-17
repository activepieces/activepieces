/**
 * @vitest-environment jsdom
 */
import { AgentConversation } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { chatApi } from '@/features/chat/lib/chat-api';
import { ChatStoreProvider } from '@/features/chat/lib/chat-store-context';
import { useAgentChat } from '@/features/chat/lib/use-chat';

vi.mock('@/components/providers/socket-provider', () => ({
  useSocket: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn() }),
  emitInProject: ({ send }: { send: () => void }) => send(),
  dropHeldEmits: () => undefined,
}));

vi.mock('@/features/chat/lib/chat-api', () => ({
  chatApi: {
    createConversation: vi.fn(async () => ({ id: 'conv-1' })),
    updateConversation: vi.fn(async () => ({ id: 'conv-1' })),
    getConversation: vi.fn(async () => ({ id: 'conv-1' })),
    getMessages: vi.fn(async () => ({ data: [], next: null })),
    sendMessage: vi.fn(async () => ({ conversationId: 'conv-1' })),
    cancelConversation: vi.fn(async () => undefined),
    getPendingGate: vi.fn(async () => null),
    getPickerConnections: vi.fn(async () => []),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('useAgentChat tool choices', () => {
  it('sends the tool choices when the chat is created', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    await act(() => result.current.setToolChoices({ search: 'model' }));
    await act(async () => {
      await result.current.sendMessage('Hi');
    });

    expect(vi.mocked(chatApi.createConversation).mock.calls[0][0].request).toMatchObject({ toolChoices: { search: 'model' } });
    expect(chatApi.updateConversation).not.toHaveBeenCalled();
  });

  it('saves a change made while the first chat is being created, before the turn starts', async () => {
    const created = deferred<AgentConversation>();
    vi.mocked(chatApi.createConversation).mockReturnValueOnce(created.promise);
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    let sending: Promise<boolean> | undefined;
    act(() => {
      sending = result.current.sendMessage('Hi');
    });
    await waitFor(() => expect(chatApi.createConversation).toHaveBeenCalled());
    await act(() => result.current.setToolChoices({ scrape: 'fetch' }));
    await act(async () => {
      created.resolve({ id: 'conv-1' } as AgentConversation);
      await sending;
    });

    expect(chatApi.updateConversation).toHaveBeenCalledWith('conv-1', { toolChoices: { scrape: 'fetch' } });
    expect(vi.mocked(chatApi.updateConversation).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(chatApi.sendMessage).mock.invocationCallOrder[0]);
  });

  it('saves quick changes in order, one after the other', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });
    await act(async () => {
      await result.current.sendMessage('Hi');
    });
    const first = deferred<AgentConversation>();
    vi.mocked(chatApi.updateConversation).mockReturnValueOnce(first.promise);

    let saves: Promise<void>[] = [];
    act(() => {
      saves = [
        result.current.setToolChoices({ search: 'model' }),
        result.current.setToolChoices({ search: 'service:tavily' }),
      ];
    });
    await waitFor(() => expect(chatApi.updateConversation).toHaveBeenCalledTimes(1));
    await act(async () => {
      first.resolve({ id: 'conv-1' } as AgentConversation);
      await Promise.all(saves);
    });

    expect(vi.mocked(chatApi.updateConversation).mock.calls.map((call) => call[1])).toEqual([
      { toolChoices: { search: 'model' } },
      { toolChoices: { search: 'service:tavily' } },
    ]);
    expect(result.current.toolChoices).toEqual({ search: 'service:tavily' });
  });
});

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <ChatStoreProvider>{children}</ChatStoreProvider>
    </QueryClientProvider>
  );
}
