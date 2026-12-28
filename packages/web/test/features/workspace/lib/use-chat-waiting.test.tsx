// @vitest-environment jsdom
import { ErrorCode } from '@activepieces/core-utils';
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getPendingGate = vi.hoisted(() => vi.fn());
vi.mock('@/features/chat/lib/chat-api', () => ({
  chatApi: { getPendingGate },
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/features/workspace/lib/use-chat-on', () => ({
  useChatOn: () => true,
}));

import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { useChatWaiting } from '@/features/workspace/lib/use-chat-waiting';

describe('useChatWaiting', () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    getPendingGate.mockReset().mockResolvedValue({ gateId: 'gate-1' });
    sessionStorage.clear();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    useChatPanel.setState({
      conversationId: 'conv-1',
      panelMounted: false,
      gateOpen: false,
      announcement: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('checks again when the window regains focus, not on a timer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderHook(() => useChatWaiting(), { wrapper });
    await waitFor(() => expect(getPendingGate).toHaveBeenCalledTimes(1));

    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(getPendingGate).toHaveBeenCalledTimes(1);

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(getPendingGate).toHaveBeenCalledTimes(2));
  });

  it('announces a waiting chat once per question, even after a reload', async () => {
    const { result, unmount } = renderHook(() => useChatWaiting(), {
      wrapper,
    });
    await waitFor(() => expect(result.current).toBe(true));
    expect(useChatPanel.getState().announcement?.text).toBe(
      'Your chat is waiting for you',
    );
    unmount();

    useChatPanel.setState({ announcement: null });
    queryClient.clear();
    const view = renderHook(() => useChatWaiting(), { wrapper });
    await waitFor(() => expect(view.result.current).toBe(true));
    expect(getPendingGate).toHaveBeenCalledTimes(2);
    expect(useChatPanel.getState().announcement).toBeNull();
  });

  it('finds a pending gate after a reload, before the panel ever mounts', async () => {
    const { result } = renderHook(() => useChatWaiting(), { wrapper });

    await waitFor(() => expect(result.current).toBe(true));
    expect(getPendingGate).toHaveBeenCalledWith('conv-1');
  });

  it('trusts the mounted panel over a cached gate once the user answered', async () => {
    const { result } = renderHook(() => useChatWaiting(), { wrapper });
    await waitFor(() => expect(result.current).toBe(true));

    useChatPanel.setState({ panelMounted: true, gateOpen: false });

    await waitFor(() => expect(result.current).toBe(false));
  });

  it.each([
    ['a deleted chat', ErrorCode.ENTITY_NOT_FOUND, null],
    ['a plan without chat', ErrorCode.FEATURE_DISABLED, 'conv-1'],
  ])('gives up at once on %s', async (_, code, conversationAfter) => {
    getPendingGate.mockReset().mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { code } },
    });
    const { result } = renderHook(() => useChatWaiting(), { wrapper });

    await waitFor(() =>
      expect(useChatPanel.getState().conversationId).toBe(conversationAfter),
    );
    await waitFor(() =>
      expect(
        queryClient.getQueryState(['chat-pending-gate', 'conv-1'])?.status,
      ).not.toBe('pending'),
    );
    expect(getPendingGate).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(false);
  });
});
