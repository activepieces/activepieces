// @vitest-environment jsdom
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import {
  FlowOperationType,
  FlowTriggerType,
  PieceSelectorConfig,
  StepLocationRelativeToParent,
} from '@activepieces/shared';
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let openedSelectorId: string | null = null;
  let pieceSelectorConfig: PieceSelectorConfig | null = null;
  return {
    getPiece: vi.fn(),
    getOpenedSelectorId: () => openedSelectorId,
    setOpenedSelectorId: (next: string | null) => {
      openedSelectorId = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getPieceSelectorConfig: () => pieceSelectorConfig,
    setPieceSelectorConfig: (next: PieceSelectorConfig | null) => {
      pieceSelectorConfig = next;
    },
  };
});

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/features/pieces/api/pieces-api', () => ({
  piecesApi: { get: mocks.getPiece },
}));

vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getProjectId: () => 'project-1' },
}));

vi.mock('@/features/platform-admin', () => ({
  aiProviderQueries: {
    useProjectAiProviders: () => ({ data: [{ provider: 'openai' }] }),
  },
}));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: { pieceSelectorConfig: mocks.getPieceSelectorConfig() },
    }),
  },
}));

vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));

vi.mock('@/app/builder/builder-hooks', () => ({
  useBuilderStateContext: <T,>(selector: (state: unknown) => T) => {
    const openedSelectorId = React.useSyncExternalStore(
      mocks.subscribe,
      mocks.getOpenedSelectorId,
    );
    return selector({
      openedPieceSelectorStepNameOrAddButtonId: openedSelectorId,
      setOpenedPieceSelectorStepNameOrAddButtonId: mocks.setOpenedSelectorId,
      setSelectedPieceMetadataInPieceSelector: () => undefined,
      flowVersion: { trigger: { type: FlowTriggerType.PIECE } },
      deselectStep: () => undefined,
    });
  },
}));

vi.mock('@/app/builder/pieces-selector/explore-tab-content', () => ({
  ExploreTabContent: () => null,
}));

vi.mock('@/app/builder/pieces-selector/approvals-tab-content', () => ({
  ApprovalsTabContent: () => null,
}));

vi.mock('@/app/builder/pieces-selector/pieces-card-list', () => ({
  PiecesCardList: () => null,
}));

import { PieceSelector } from '@/app/builder/pieces-selector';
import { pieceCacheUtils, PieceSelectorOperation } from '@/features/pieces';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

describe('PieceSelector AI & Agents tab', () => {
  afterEach(() => {
    act(() => mocks.setOpenedSelectorId(null));
    mocks.setPieceSelectorConfig(null);
    mocks.getPiece.mockReset();
  });

  it('stays hidden while the AI piece is still loading', async () => {
    mocks.getPiece.mockReturnValue(new Promise(() => undefined));
    mountSelector();

    await openSelector();

    expect(screen.getByRole('tab', { name: 'Apps' })).toBeTruthy();
    expect(aiTab()).toBeNull();
  });

  it('requests an excluded AI piece once across reopens, a new selector and a window focus', async () => {
    mocks.getPiece.mockRejectedValue(apiError(404));
    const queryClient = createQueryClient();
    const { rerender } = render(
      selectorTree({ queryClient, withSecondSelector: false }),
    );
    await waitFor(() => expect(mocks.getPiece).toHaveBeenCalledTimes(1));
    await settle();

    for (let open = 0; open < 5; open++) {
      await openSelector();
      expect(aiTab()).toBeNull();
      act(() => mocks.setOpenedSelectorId(null));
    }

    rerender(selectorTree({ queryClient, withSecondSelector: true }));
    await settle();
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await openSelector();

    expect(aiTab()).toBeNull();
    expect(mocks.getPiece).toHaveBeenCalledTimes(1);
  });

  it('stays hidden after a server error and asks again on the next open', async () => {
    const retry = Promise.withResolvers<ReturnType<typeof aiPiece>>();
    mocks.getPiece
      .mockRejectedValueOnce(apiError(500))
      .mockReturnValueOnce(retry.promise);
    const queryClient = mountSelector();
    await waitFor(() => expect(aiPieceQueryStatus(queryClient)).toBe('error'));

    await openSelector();

    expect(mocks.getPiece).toHaveBeenCalledTimes(2);
    expect(aiTab()).toBeNull();

    await act(async () => retry.resolve(aiPiece()));

    expect(
      await screen.findByRole('tab', { name: 'AI & Agents' }),
    ).toBeTruthy();
  });

  it('follows a piece set change once the piece caches are invalidated', async () => {
    const refetch = Promise.withResolvers<ReturnType<typeof aiPiece>>();
    mocks.getPiece
      .mockRejectedValueOnce(apiError(404))
      .mockReturnValueOnce(refetch.promise);
    const queryClient = mountSelector();
    await waitFor(() =>
      expect(aiPieceQueryStatus(queryClient)).toBe('success'),
    );
    await openSelector();

    await act(async () => {
      pieceCacheUtils.invalidatePieceCaches(queryClient).catch(() => undefined);
    });

    expect(mocks.getPiece).toHaveBeenCalledTimes(2);
    expect(aiTab()).toBeNull();

    await act(async () => refetch.resolve(aiPiece()));

    expect(
      await screen.findByRole('tab', { name: 'AI & Agents' }),
    ).toBeTruthy();
  });

  it('stays hidden when the AI piece loads without actions', async () => {
    mocks.getPiece.mockResolvedValue({ ...aiPiece(), actions: {} });
    const queryClient = mountSelector();
    await waitFor(() =>
      expect(aiPieceQueryStatus(queryClient)).toBe('success'),
    );

    await openSelector();

    expect(screen.getByRole('tab', { name: 'Apps' })).toBeTruthy();
    expect(aiTab()).toBeNull();
  });

  it('shows once the AI piece loads with actions and stays on reopen', async () => {
    mocks.getPiece.mockResolvedValue(aiPiece());
    mountSelector();

    await openSelector();
    expect(
      await screen.findByRole('tab', { name: 'AI & Agents' }),
    ).toBeTruthy();

    act(() => mocks.setOpenedSelectorId(null));
    await openSelector();

    expect(aiTab()).toBeTruthy();
    expect(mocks.getPiece).toHaveBeenCalledTimes(1);
  });

  it('stays hidden when the platform hides it in the selector customization', async () => {
    mocks.setPieceSelectorConfig({
      tabs: [
        {
          id: 'AI_AND_AGENTS',
          kind: 'BUILTIN',
          builtinTab: 'AI_AND_AGENTS',
          hidden: true,
        },
      ],
    });
    mocks.getPiece.mockResolvedValue(aiPiece());
    const queryClient = mountSelector();
    await waitFor(() =>
      expect(aiPieceQueryStatus(queryClient)).toBe('success'),
    );

    await openSelector();

    expect(screen.getByRole('tab', { name: 'Apps' })).toBeTruthy();
    expect(aiTab()).toBeNull();
  });
});

const ADD_ACTION: PieceSelectorOperation = {
  type: FlowOperationType.ADD_ACTION,
  actionLocation: {
    parentStep: 'trigger',
    stepLocationRelativeToParent: StepLocationRelativeToParent.AFTER,
  },
};

function mountSelector(): QueryClient {
  const queryClient = createQueryClient();
  render(selectorTree({ queryClient, withSecondSelector: false }));
  return queryClient;
}

function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function selectorTree({
  queryClient,
  withSecondSelector,
}: {
  queryClient: QueryClient;
  withSecondSelector: boolean;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <PieceSelector id="add-step" operation={ADD_ACTION}>
        <button type="button">{'Add step'}</button>
      </PieceSelector>
      {withSecondSelector && (
        <PieceSelector id="add-another-step" operation={ADD_ACTION}>
          <button type="button">{'Add another step'}</button>
        </PieceSelector>
      )}
    </QueryClientProvider>
  );
}

async function openSelector() {
  fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
  await settle();
}

async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

function aiTab() {
  return screen.queryByRole('tab', { name: 'AI & Agents' });
}

function aiPieceQueryStatus(queryClient: QueryClient) {
  return queryClient
    .getQueryCache()
    .findAll({ queryKey: ['piece-availability', '@activepieces/piece-ai'] })[0]
    ?.state.status;
}

function aiPiece() {
  return {
    name: '@activepieces/piece-ai',
    displayName: 'AI',
    actions: { askAi: { name: 'askAi', displayName: 'Ask AI' } },
    triggers: {},
  };
}

function apiError(status: number) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError(
    `Request failed with status code ${status}`,
    'ERR_BAD_RESPONSE',
    config,
    undefined,
    { data: {}, status, statusText: '', headers: {}, config },
  );
}
