/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document */
import { PieceMetadataModel } from '@activepieces/pieces-framework';
import { formErrors } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PieceOAuthSheet } from '@/app/routes/platform/setup/pieces/piece-page/piece-oauth-sheet';

const state = vi.hoisted(() => ({
  savedApp: null as null | { id: string; clientId: string },
  isLoading: false,
  upsert: vi.fn(),
  deleteApp: vi.fn(),
  onOpenChange: vi.fn(),
}));

vi.mock('i18next', () => ({
  t: (key: string) => key,
}));

vi.mock('@/features/connections', () => ({
  oauthAppsQueries: {
    useOAuthAppConfigured: () => ({
      oauth2App: state.savedApp ?? undefined,
      refetch: vi.fn(),
      isLoading: state.isLoading,
    }),
    usePiecesOAuth2AppsMap: () => ({
      data: {
        '@activepieces/piece-slack': {
          cloudOAuth2App: { clientId: 'cloud-client' },
          platformOAuth2App: null,
        },
      },
    }),
  },
  oauthAppsMutations: {
    useUpsertOAuthApp: () => ({ mutate: state.upsert, isPending: false }),
    useDeleteOAuthApp: () => ({ mutate: state.deleteApp, isPending: false }),
  },
}));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: {
    useFlag: () => ({ data: 'https://example.com/redirect' }),
  },
}));

vi.mock('@/features/pieces', () => ({
  PieceIcon: () => null,
}));

vi.mock('@/components/custom/clipboard/copy-to-clipboard', () => ({
  CopyToClipboardInput: () => null,
}));

vi.mock('@/app/components/admin', () => ({
  adminLayout: { sheet: { md: '' } },
}));

vi.mock('@/components/ui/sheet', () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null,
  SheetContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SheetHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SheetTitle: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
  ),
  SheetDescription: ({ children }: { children: React.ReactNode }) => (
    <p>{children}</p>
  ),
}));

vi.mock('@/components/custom/delete-dialog', () => ({
  ConfirmationDeleteDialog: ({
    open,
    title,
    buttonText,
    mutationFn,
    onOpenChange,
  }: {
    open: boolean;
    title: string;
    buttonText: string;
    mutationFn: () => Promise<void>;
    onOpenChange: (open: boolean) => void;
  }) =>
    open ? (
      <div role="alertdialog">
        <h3>{title}</h3>
        <button
          type="button"
          onClick={() => {
            mutationFn()
              .then(() => onOpenChange(false))
              .catch(() => undefined);
          }}
        >
          {buttonText}
        </button>
      </div>
    ) : null,
}));

const slack: PieceMetadataModel = {
  name: '@activepieces/piece-slack',
  displayName: 'Slack',
  logoUrl: '',
  description: '',
  authors: [],
  version: '0.1.0',
  actions: {},
  triggers: {},
  contextInfo: undefined,
  projectUsage: 0,
  pieceType: PieceMetadataModel.shape.pieceType.def.entries.OFFICIAL,
  packageType: PieceMetadataModel.shape.packageType.def.entries.REGISTRY,
};

function renderSheet() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PieceOAuthSheet
        piece={slack}
        open={true}
        onOpenChange={state.onOpenChange}
      />
    </QueryClientProvider>,
  );
}

function pickOption(name: RegExp) {
  fireEvent.click(screen.getByRole('radio', { name }));
}

function type({ label, value }: { label: RegExp; value: string }) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function save() {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state.savedApp = null;
  state.isLoading = false;
  state.upsert.mockReset();
  state.deleteApp.mockReset();
  state.onOpenChange.mockReset();
});

describe('PieceOAuthSheet', () => {
  it('saves a new company app without asking', async () => {
    renderSheet();
    pickOption(/^Your company's own app/);
    type({ label: /^Client ID/, value: ' client-1 ' });
    type({ label: /^Client secret/, value: 'secret-1' });
    save();

    await waitFor(() =>
      expect(state.upsert).toHaveBeenCalledWith({
        pieceName: slack.name,
        clientId: 'client-1',
        clientSecret: 'secret-1',
      }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('requires a secret for a new company app', async () => {
    renderSheet();
    pickOption(/^Your company's own app/);
    type({ label: /^Client ID/, value: 'client-1' });
    save();

    expect(await screen.findByText(formErrors.required)).toBeTruthy();
    expect(state.upsert).not.toHaveBeenCalled();
  });

  it('replaces the secret of the saved app without asking', async () => {
    state.savedApp = { id: 'app-1', clientId: 'client-1' };
    renderSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    type({ label: /^Client secret/, value: 'secret-2' });
    save();

    await waitFor(() =>
      expect(state.upsert).toHaveBeenCalledWith({
        pieceName: slack.name,
        clientId: 'client-1',
        clientSecret: 'secret-2',
      }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('asks for a new secret and a confirmation before changing the client ID', async () => {
    state.savedApp = { id: 'app-1', clientId: 'client-1' };
    renderSheet();
    type({ label: /^Client ID/, value: 'client-2' });
    save();

    expect(await screen.findByText(formErrors.required)).toBeTruthy();

    type({ label: /^Client secret/, value: 'secret-2' });
    save();

    expect(await screen.findByText('Change the client ID?')).toBeTruthy();
    expect(state.upsert).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Change client ID' }));

    await waitFor(() =>
      expect(state.upsert).toHaveBeenCalledWith({
        pieceName: slack.name,
        clientId: 'client-2',
        clientSecret: 'secret-2',
      }),
    );
  });

  it('asks before deleting the saved app when switching to the default app', async () => {
    state.savedApp = { id: 'app-1', clientId: 'client-1' };
    renderSheet();
    pickOption(/^Default app/);
    save();

    expect(
      await screen.findByText('Stop using your {piece} app?'),
    ).toBeTruthy();
    expect(state.deleteApp).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Stop using my app' }));

    await waitFor(() => expect(state.deleteApp).toHaveBeenCalledWith('app-1'));
  });

  it('closes without a request when the default app stays in use', async () => {
    renderSheet();
    pickOption(/^Your company's own app/);
    type({ label: /^Client ID/, value: 'client-1' });
    pickOption(/^Default app/);
    save();

    await waitFor(() => expect(state.onOpenChange).toHaveBeenCalledWith(false));
    expect(state.upsert).not.toHaveBeenCalled();
    expect(state.deleteApp).not.toHaveBeenCalled();
  });

  it('waits for the saved app before showing the choices', () => {
    state.isLoading = true;
    renderSheet();

    expect(screen.queryByRole('radio')).toBeNull();
  });
});
