/**
 * @vitest-environment jsdom
 */
import { ErrorCode } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { AxiosError } from 'axios';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adminPageDismissal } from '@/features/chat/lib/admin-page-dismissal';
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

describe('useAgentChat sendMessage result', () => {
  it('says a run started when the send went through', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    let started: boolean | undefined;
    await act(async () => {
      started = await result.current.sendMessage('Hi');
    });

    expect(started).toBe(true);
  });

  it('says nothing started when the send fails', async () => {
    vi.mocked(chatApi.sendMessage).mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    let started: boolean | undefined;
    await act(async () => {
      started = await result.current.sendMessage('Hi');
    });

    expect(started).toBe(false);
  });

  it('says nothing started when the credits ran out', async () => {
    const quota = new AxiosError('quota');
    quota.response = {
      data: { code: ErrorCode.QUOTA_EXCEEDED },
    } as AxiosError['response'];
    vi.mocked(chatApi.sendMessage).mockRejectedValueOnce(quota);
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    let started: boolean | undefined;
    await act(async () => {
      started = await result.current.sendMessage('Hi');
    });

    expect(started).toBe(false);
  });

  it('says nothing started when the send was stopped before it left', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    let started: boolean | undefined;
    await act(async () => {
      const pending = result.current.sendMessage('Hi');
      result.current.cancelStream();
      started = await pending;
    });

    expect(started).toBe(false);
    expect(chatApi.sendMessage).not.toHaveBeenCalled();
  });
});

describe('useAgentChat page context on the admin page', () => {
  afterEach(() => {
    adminPageDismissal.reset();
    window.history.pushState({}, '', '/');
  });

  it('sends the admin page with a plain send', async () => {
    window.history.pushState({}, '', '/platform/users');
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    await act(async () => {
      await result.current.sendMessage('Skip these questions');
    });

    expect(chatApi.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        pageContext: {
          kind: 'platform-admin',
          doc: 'admin-guide/guides/permissions',
        },
      }),
    );
  });

  it('sends no page with a plain send once the admin page chip is removed', async () => {
    window.history.pushState({}, '', '/platform/users');
    adminPageDismissal.dismiss('/platform/users');
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    await act(async () => {
      await result.current.sendMessage('Skip these questions');
    });

    expect(chatApi.sendMessage).toHaveBeenCalledWith(
      expect.not.objectContaining({ pageContext: expect.anything() }),
    );
  });
});

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <ChatStoreProvider>{children}</ChatStoreProvider>
    </QueryClientProvider>
  );
}
