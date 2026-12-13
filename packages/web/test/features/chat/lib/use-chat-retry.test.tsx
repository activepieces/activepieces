/**
 * @vitest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { chatApi } from '@/features/chat/lib/chat-api';
import { ChatStoreProvider } from '@/features/chat/lib/chat-store-context';
import { SendResult, useAgentChat } from '@/features/chat/lib/use-chat';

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
    sendMessage: vi.fn(async () => {
      throw new Error('The model did not answer');
    }),
    cancelConversation: vi.fn(async () => undefined),
    getPendingGate: vi.fn(async () => null),
    getPickerConnections: vi.fn(async () => []),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('useAgentChat retryLastMessage', () => {
  it('resends the files of the last message', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    await act(() => result.current.sendMessage('Summarise this file', [file]));
    await act(() => result.current.retryLastMessage('Summarise this file'));

    await waitFor(() => expect(sentFileNames()).toHaveLength(2));
    expect(sentFileNames()).toEqual([['notes.txt'], ['notes.txt']]);
  });

  it('retries the message that failed, not an older one from the transcript', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    await act(() => result.current.sendMessage('New question', [file]));
    await act(() => result.current.retryLastMessage('Older question'));

    await waitFor(() => expect(sentContents()).toHaveLength(2));
    expect(sentContents()[1]).toBe('New question');
    expect(sentFileNames()[1]).toEqual(['notes.txt']);
  });

  it('reports a retry that failed, and one that was sent', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    await act(() => result.current.sendMessage('New question'));
    const results: SendResult[] = [];
    await act(async () => {
      results.push(await result.current.retryLastMessage('New question'));
    });
    vi.mocked(chatApi.sendMessage).mockResolvedValueOnce({
      conversationId: 'conv-1',
    });
    await act(async () => {
      results.push(await result.current.retryLastMessage('New question'));
    });

    expect(results).toEqual(['failed', 'sent']);
  });

  it('retries a message that only had a file', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    await act(() => result.current.sendMessage('', [file]));
    await act(() => result.current.retryLastMessage(''));

    await waitFor(() => expect(sentFileNames()).toHaveLength(2));
    expect(sentFileNames()[1]).toEqual(['notes.txt']);
  });
});

describe('useAgentChat file previews', () => {
  it('keeps the image of a reply in progress when a later send is refused', async () => {
    const revoked = vi.fn();
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: vi.fn(() => 'blob:first'),
        revokeObjectURL: revoked,
      }),
    );
    vi.mocked(chatApi.sendMessage).mockImplementationOnce(
      () => new Promise(() => undefined),
    );
    const { result } = renderHook(() => useAgentChat(), { wrapper });
    const image = new File(['x'], 'shot.png', { type: 'image/png' });
    act(() => {
      void result.current.sendMessage('Look', [image]);
    });
    await waitFor(() => expect(chatApi.sendMessage).toHaveBeenCalled());

    const tooBig = new File(['a'], 'big.csv', { type: 'text/csv' });
    Object.defineProperty(tooBig, 'size', { value: 11 * 1024 * 1024 });
    await act(() => result.current.sendMessage('Now this', [tooBig]));

    expect(revoked).not.toHaveBeenCalledWith('blob:first');
  });
});

describe('useAgentChat send', () => {
  it.each([
    ['notes.md', '', 'text/markdown'],
    ['todo.txt', '', 'text/plain'],
    ['leads.csv', 'application/vnd.ms-excel', 'text/csv'],
  ])('sends %s (type "%s") as %s', async (name, type, mimeType) => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    await act(() =>
      result.current.sendMessage('Read this', [
        new File(['a'], name, { type }),
      ]),
    );

    expect(sentMimeTypes()).toEqual([[mimeType]]);
  });

  it('says whether the message was sent', async () => {
    const { result } = renderHook(() => useAgentChat(), { wrapper });

    const failed = await act(() => result.current.sendMessage('Hello'));
    vi.mocked(chatApi.sendMessage).mockResolvedValueOnce({
      conversationId: 'conv-1',
    });
    const sent = await act(() => result.current.sendMessage('Hello again'));

    expect(failed).toBe(false);
    expect(sent).toBe(true);
  });
});

function sentContents(): string[] {
  return vi
    .mocked(chatApi.sendMessage)
    .mock.calls.map(([params]) => params.content);
}

function sentFileNames(): string[][] {
  return vi
    .mocked(chatApi.sendMessage)
    .mock.calls.map(([params]) => (params.files ?? []).map((f) => f.name));
}

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <ChatStoreProvider>{children}</ChatStoreProvider>
    </QueryClientProvider>
  );
}

function sentMimeTypes(): string[][] {
  return vi
    .mocked(chatApi.sendMessage)
    .mock.calls.map(([params]) => (params.files ?? []).map((f) => f.mimeType));
}
