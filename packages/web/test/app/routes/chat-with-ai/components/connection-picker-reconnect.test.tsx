/**
 * @vitest-environment jsdom
 */
import { AppConnectionStatus } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ConnectionPickerCard } from '@/app/routes/chat-with-ai/components/connection-picker-card';

const server = vi.hoisted(() => ({
  growthStatus: 'ERROR',
  listCalls: 0,
  pickerConnections: null as null | {
    connections: unknown[];
    reconnectOnly: boolean;
    projectId?: string;
  },
}));

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? '')),
}));

vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getProjectId: () => 'project-session' },
}));

vi.mock('@/app/routes/chat-with-ai/lib/use-conversation-id', () => ({
  useConversationId: () => 'conversation-1',
}));

vi.mock('@/features/chat/lib/chat-api', () => ({
  chatApi: {
    getConversation: vi.fn(async () => ({ projectId: null })),
    getPickerConnections: vi.fn(async () => {
      if (!server.pickerConnections) throw new Error('down');
      return server.pickerConnections;
    }),
  },
}));

vi.mock('@/features/pieces', () => ({
  piecesHooks: {
    usePiece: () => ({
      pieceModel: { name: '@activepieces/piece-slack', logoUrl: '' },
      isLoading: false,
    }),
  },
}));

vi.mock('@/features/pieces/components/piece-icon-from-name', () => ({
  PieceIconWithPieceName: () => null,
}));

vi.mock('@/features/connections/api/app-connections', () => ({
  appConnectionsApi: {
    list: vi.fn(async ({ projectId }: { projectId: string }) => {
      server.listCalls += 1;
      const rows = [
        {
          externalId: 'northwind',
          displayName: 'Northwind workspace',
          projectIds: ['project-session'],
          status: 'ACTIVE',
          updated: '2026-12-01T00:00:00.000Z',
        },
        {
          externalId: 'growth',
          displayName: 'Growth',
          projectIds: ['project-other'],
          status: server.growthStatus,
          updated: '2026-12-02T00:00:00.000Z',
        },
      ];
      return { data: rows.filter((r) => r.projectIds.includes(projectId)) };
    }),
  },
}));

vi.mock('@/app/connections/create-edit-connection-dialog', () => ({
  CreateOrEditConnectionDialog: ({
    open,
    setOpen,
  }: {
    open: boolean;
    setOpen: (open: boolean, connection?: unknown) => void;
  }) =>
    open ? (
      <button
        type="button"
        onClick={() => {
          server.growthStatus = 'ACTIVE';
          setOpen(false, {
            externalId: 'growth',
            displayName: 'Growth',
            projectIds: ['project-other'],
            status: 'ACTIVE',
          });
        }}
      >
        Save dialog
      </button>
    ) : null,
}));

const picker = {
  piece: 'slack',
  displayName: 'Slack',
  connections: [
    {
      label: 'Northwind workspace',
      project: 'Northwind Trading',
      externalId: 'northwind',
      projectId: 'project-session',
      status: AppConnectionStatus.ACTIVE,
    },
    {
      label: 'Growth',
      project: 'Growth experiments',
      externalId: 'growth',
      projectId: 'project-other',
      status: AppConnectionStatus.ERROR,
    },
  ],
};

function renderCard(
  onResolve: (payload: Record<string, unknown>) => void,
  cardPicker: Parameters<typeof ConnectionPickerCard>[0]['picker'] = picker,
) {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <ConnectionPickerCard picker={cardPicker} onResolve={onResolve} />
    </QueryClientProvider>,
  );
}

function account(index: number, status = AppConnectionStatus.ACTIVE) {
  return {
    label: `Account ${index}`,
    project: `Project ${index}`,
    externalId: `account-${index}`,
    projectId: 'project-unlisted',
    status,
  };
}

function isEnabled(el: HTMLElement) {
  return !(el as HTMLButtonElement).disabled;
}

async function reconnectGrowth() {
  const reconnect = await screen.findByRole('button', {
    name: /reconnect growth|^reconnect$/i,
  });
  await waitFor(() => expect(isEnabled(reconnect)).toBe(true));
  fireEvent.click(reconnect);
  fireEvent.click(screen.getByRole('button', { name: 'Save dialog' }));
}

describe('connection picker reconnect', () => {
  beforeEach(() => {
    server.growthStatus = 'ERROR';
    server.listCalls = 0;
    server.pickerConnections = null;
  });

  it("answers with the reconnected account's own project, not the session's", async () => {
    const onResolve = vi.fn();
    renderCard(onResolve);

    await reconnectGrowth();
    const use = screen.queryByRole('button', { name: 'Use this account' });
    if (use) {
      await waitFor(() => expect(isEnabled(use)).toBe(true));
      fireEvent.click(use);
    }

    await waitFor(() => expect(onResolve).toHaveBeenCalled());
    expect(onResolve).toHaveBeenLastCalledWith(
      expect.objectContaining({
        connectionExternalId: 'growth',
        projectId: 'project-other',
      }),
    );
  });

  it('waits on the card with the reconnected account picked and its status refetched', async () => {
    const onResolve = vi.fn();
    renderCard(onResolve);
    await waitFor(() => expect(server.listCalls).toBeGreaterThan(0));

    const callsBefore = server.listCalls;
    await reconnectGrowth();

    await waitFor(() => expect(server.listCalls).toBeGreaterThan(callsBefore));
    expect(onResolve).not.toHaveBeenCalled();
    await screen.findByRole('radio', { name: /Growth/, checked: true });
  });

  it('shows a failed account load at once, without waiting on retries', async () => {
    renderCard(vi.fn(), { piece: 'slack', displayName: 'Slack' });

    await screen.findByText("Couldn't load your accounts");
    expect(screen.queryAllByRole('button', { name: 'Try again' })).toHaveLength(
      1,
    );
  });

  it('keeps the picked account in view while a search hides it', async () => {
    renderCard(vi.fn(), {
      piece: 'slack',
      displayName: 'Slack',
      connections: [1, 2, 3, 4, 5, 6].map((i) => account(i)),
    });

    fireEvent.click(await screen.findByRole('radio', { name: /Account 3/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search accounts' }), {
      target: { value: 'Account 5' },
    });

    const shown = screen.getAllByRole('radio').map((row) => ({
      name: row.textContent,
      checked: row.getAttribute('aria-checked'),
    }));
    expect(shown).toEqual([
      { name: 'Account 3Project 3', checked: 'true' },
      { name: 'Account 5Project 5', checked: 'false' },
    ]);
  });

  it('sends the top match, not the picked account, on Enter in the search', async () => {
    const onResolve = vi.fn();
    renderCard(onResolve, {
      piece: 'slack',
      displayName: 'Slack',
      connections: [1, 2, 3, 4, 5, 6].map((i) => account(i)),
    });
    const use = await screen.findByRole('button', { name: 'Use this account' });
    await waitFor(() => expect(isEnabled(use)).toBe(true));

    const search = screen.getByRole('textbox', { name: 'Search accounts' });
    fireEvent.change(search, { target: { value: 'Account 5' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(onResolve).toHaveBeenCalledWith(
      expect.objectContaining({ connectionExternalId: 'account-5' }),
    );
  });

  it('lets an IME finish its text on Enter in the search', async () => {
    const onResolve = vi.fn();
    renderCard(onResolve, {
      piece: 'slack',
      displayName: 'Slack',
      connections: [1, 2, 3, 4, 5, 6].map((i) => account(i)),
    });
    const use = await screen.findByRole('button', { name: 'Use this account' });
    await waitFor(() => expect(isEnabled(use)).toBe(true));

    const search = screen.getByRole('textbox', { name: 'Search accounts' });
    fireEvent.change(search, { target: { value: 'Account 5' } });
    fireEvent.keyDown(search, { key: 'Enter', isComposing: true });

    expect(onResolve).not.toHaveBeenCalled();
  });

  it("connects a deleted pinned account again in the agent's project, not the session's", async () => {
    server.pickerConnections = {
      connections: [],
      reconnectOnly: true,
      projectId: 'project-agent',
    };
    const onResolve = vi.fn();
    renderCard(onResolve, { piece: 'slack', displayName: 'Slack' });

    fireEvent.click(
      await screen.findByRole('button', { name: 'Connect again' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save dialog' }));

    await waitFor(() => expect(onResolve).toHaveBeenCalled());
    expect(onResolve).toHaveBeenLastCalledWith(
      expect.objectContaining({ projectId: 'project-agent' }),
    );
  });

  it('lists pinned accounts that all need a sign-in without radios', async () => {
    server.pickerConnections = {
      connections: [
        account(1, AppConnectionStatus.ERROR),
        account(2, AppConnectionStatus.ERROR),
      ],
      reconnectOnly: true,
    };
    renderCard(vi.fn(), { piece: 'slack', displayName: 'Slack' });

    expect(
      await screen.findAllByRole('button', { name: /Reconnect Account/ }),
    ).toHaveLength(2);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });
});
