// @vitest-environment jsdom
import { LocalesEnum } from '@activepieces/core-utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';

const mocks = vi.hoisted(() => ({
  language: 'ja',
  getPiece: vi.fn(),
  listConnections: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: mocks.language },
    t: (key: string) => key,
  }),
}));

vi.mock('@/features/pieces/api/pieces-api', () => ({
  piecesApi: { get: mocks.getPiece },
}));

vi.mock('@/features/connections/api/app-connections', () => ({
  appConnectionsApi: { list: mocks.listConnections },
}));

vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getProjectId: () => 'project-id' },
}));

function renderEmbeddingConnectionHook() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(
    () =>
      piecesHooks.usePieceForEmbeddingConnection({
        pieceName: '@activepieces/piece-openai',
        connectionExternalId: 'my-connection',
      }),
    { wrapper },
  );
}

describe('usePieceForEmbeddingConnection', () => {
  beforeEach(() => {
    mocks.language = 'ja';
    mocks.getPiece.mockReset().mockResolvedValue({});
    mocks.listConnections.mockReset();
  });

  it('asks for the piece in the active language when the connection is new', async () => {
    mocks.listConnections.mockResolvedValue({ data: [] });

    const { result } = renderEmbeddingConnectionHook();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mocks.getPiece).toHaveBeenCalledWith({
      name: '@activepieces/piece-openai',
      locale: LocalesEnum.JAPANESE,
    });
  });

  it('asks for the pinned piece version in the active language when reconnecting', async () => {
    mocks.listConnections.mockResolvedValue({
      data: [
        {
          externalId: 'my-connection',
          pieceName: '@activepieces/piece-openai',
          pieceVersion: '0.13.5',
        },
      ],
    });

    const { result } = renderEmbeddingConnectionHook();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mocks.getPiece).toHaveBeenCalledWith({
      name: '@activepieces/piece-openai',
      version: '0.13.5',
      locale: LocalesEnum.JAPANESE,
    });
  });

  it('fetches the piece again when the language changes', async () => {
    mocks.listConnections.mockResolvedValue({ data: [] });

    const { result, rerender } = renderEmbeddingConnectionHook();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    mocks.language = 'de';
    rerender();

    await waitFor(() =>
      expect(mocks.getPiece).toHaveBeenLastCalledWith({
        name: '@activepieces/piece-openai',
        locale: LocalesEnum.GERMAN,
      }),
    );
  });
});
