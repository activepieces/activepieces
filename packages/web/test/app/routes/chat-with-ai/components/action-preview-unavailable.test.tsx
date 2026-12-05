// @vitest-environment jsdom
/* eslint-disable jest-dom/prefer-in-document */
import { ActionPreviewEvent } from '@activepieces/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ embedded: false }));

vi.mock('i18next', () => ({
  t: (key: string, vars?: Record<string, string>) =>
    key.replace(/\{(\w+)\}/g, (_m, name) => vars?.[name] ?? ''),
}));
vi.mock('@/components/providers/embed-provider', () => ({
  useEmbedding: () => ({ embedState: { isEmbedded: mocks.embedded } }),
}));
vi.mock('@/features/pieces/hooks/pieces-hooks', () => ({
  piecesHooks: { usePieceSummary: () => ({ summary: undefined }) },
}));

import { ActionPreviewCard } from '@/app/routes/chat-with-ai/components/action-preview-card';
import { AppLinkProvider } from '@/components/prompt-kit/app-link';

const preview = {
  actionName: 'ap_platform_write',
  pieceName: '',
  actionDisplayName: 'POST /api/v1/api-keys/k1',
  input: { method: 'POST', path: '/api/v1/api-keys/k1' },
} as unknown as ActionPreviewEvent;

function setup({ opened }: { opened: boolean }) {
  const open = vi.fn(() => opened);
  const onCancel = vi.fn();
  render(
    <MemoryRouter>
      <AppLinkProvider value={{ open, label: (route) => route }}>
        <ActionPreviewCard
          preview={preview}
          onRun={vi.fn()}
          onCancel={onCancel}
        />
      </AppLinkProvider>
    </MemoryRouter>,
  );
  return { open, onCancel };
}

describe('ActionPreviewCard for a write chat cannot run', () => {
  beforeEach(() => {
    mocks.embedded = false;
  });

  it.each([true, false])(
    'when the page opens=%s, cancels only then',
    (opened) => {
      const { open, onCancel } = setup({ opened });
      expect(
        screen.getByText('Not available from chat · API Keys'),
      ).toBeTruthy();
      fireEvent.click(screen.getByText('Open page'));
      expect(open).toHaveBeenCalledWith(
        expect.objectContaining({ route: '/platform/api-keys' }),
      );
      expect(onCancel).toHaveBeenCalledTimes(opened ? 1 : 0);
    },
  );

  it('offers only Cancel when embedded', () => {
    mocks.embedded = true;
    const { open } = setup({ opened: true });
    expect(screen.queryByText('Open page')).toBeNull();
    fireEvent.click(screen.getByText('Cancel'));
    expect(open).not.toHaveBeenCalled();
  });
});
