/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document */
import { PieceMetadataModel } from '@activepieces/pieces-framework';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PieceConnectionsSection } from '@/app/routes/platform/setup/pieces/piece-page/piece-connections-section';

const state = vi.hoisted(() => {
  const row = ({
    id,
    displayName,
    status,
  }: {
    id: string;
    displayName: string;
    status: string;
  }) => ({
    id,
    displayName,
    status,
    pieceName: '@activepieces/piece-slack',
    scope: 'PROJECT',
    projects: [] as { id: string; displayName: string }[],
    projectIds: [] as string[],
    preSelectForNewProjects: false,
    flowIds: [],
    owner: null,
  });
  return {
    row,
    broken: row({
      id: 'conn-broken',
      displayName: 'Broken Slack',
      status: 'ERROR',
    }),
    healthy: row({
      id: 'conn-ok',
      displayName: 'Team Slack',
      status: 'ACTIVE',
    }),
    latest: [] as ReturnType<typeof row>[],
    projects: [] as { id: string; type: string }[],
    countsQuery: {
      isPending: false,
      isSuccess: true,
      data: new Map<
        string,
        { pieceName: string; total: number; errorCount: number }
      >(),
    },
    navigate: vi.fn(),
    list: vi.fn(),
  };
});

vi.mock('i18next', () => ({
  t: (key: string) => key,
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => state.navigate,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: { id: 'platform-1', plan: { globalConnectionsEnabled: false } },
    }),
  },
}));

vi.mock('@/features/projects', () => ({
  getProjectName: (project: { displayName: string }) => project.displayName,
  projectCollectionUtils: { useAll: () => ({ data: state.projects }) },
}));

vi.mock(
  '@/app/routes/platform/setup/pieces/pieces-v5-api',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('@/app/routes/platform/setup/pieces/pieces-v5-api')
    >()),
    piecesV5Queries: { useConnectionCounts: () => state.countsQuery },
  }),
);

vi.mock('@/features/platform-admin/api/platform-app-connections-api', () => ({
  platformAppConnectionsApi: { list: state.list },
}));

vi.mock('@/app/components/admin', () => ({
  AdminSection: ({ children }: { children: React.ReactNode }) => (
    <section>{children}</section>
  ),
  SettingsPanel: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  StatusDot: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

vi.mock('@/app/connections/create-edit-connection-dialog', () => ({
  CreateOrEditConnectionDialog: () => null,
}));

vi.mock('@/app/routes/platform/connections/connection-dialogs', () => ({
  ReconnectPlatformConnectionDialog: () => null,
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

function setCounts({
  total,
  errorCount,
}: {
  total: number;
  errorCount: number;
}) {
  state.countsQuery = {
    isPending: false,
    isSuccess: true,
    data: new Map([[slack.name, { pieceName: slack.name, total, errorCount }]]),
  };
}

function globalRow({
  projectIds,
  preSelectForNewProjects,
}: {
  projectIds: string[];
  preSelectForNewProjects: boolean;
}) {
  return {
    ...state.row({
      id: 'conn-global',
      displayName: 'Global Slack',
      status: 'ACTIVE',
    }),
    scope: 'PLATFORM',
    projectIds,
    projects: projectIds.map((id) => ({ id, displayName: id })),
    preSelectForNewProjects,
  };
}

function renderSection() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PieceConnectionsSection piece={slack} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.navigate.mockReset();
  state.list.mockReset();
  state.list.mockImplementation(async ({ status }: { status?: string[] }) => ({
    data: status ? [state.broken] : state.latest,
    next: null,
  }));
  state.latest = [state.healthy];
  state.projects = [];
  setCounts({ total: 2, errorCount: 1 });
});

describe('PieceConnectionsSection', () => {
  it('links an error row with the filters of the error query', async () => {
    renderSection();
    fireEvent.click(await screen.findByText('Broken Slack'));

    expect(state.navigate).toHaveBeenCalledWith(
      '/platform/connections?pieceName=%40activepieces%2Fpiece-slack&connectionId=conn-broken&status=ERROR',
    );
  });

  it('links a healthy row with the piece filter only', async () => {
    renderSection();
    fireEvent.click(await screen.findByText('Team Slack'));

    expect(state.navigate).toHaveBeenCalledWith(
      '/platform/connections?pieceName=%40activepieces%2Fpiece-slack&connectionId=conn-ok',
    );
  });

  it('skips the error query when no connection needs reconnecting', async () => {
    setCounts({ total: 1, errorCount: 0 });
    renderSection();
    await screen.findByText('Team Slack');

    expect(state.list).toHaveBeenCalledTimes(1);
    expect(state.list).toHaveBeenCalledWith({
      pieceName: [slack.name],
      limit: 2,
    });
  });

  it('lists nothing when the piece has no connections', async () => {
    state.countsQuery = { isPending: false, isSuccess: true, data: new Map() };
    renderSection();

    expect(await screen.findByText('No connections yet')).toBeTruthy();
    expect(state.list).not.toHaveBeenCalled();
  });

  it('waits for the counts before listing', () => {
    state.countsQuery = { isPending: true, isSuccess: false, data: new Map() };
    renderSection();

    expect(screen.queryByText('No connections yet')).toBeNull();
    expect(state.list).not.toHaveBeenCalled();
  });

  it('lists errors first when the counts fail to load', async () => {
    state.countsQuery = { isPending: false, isSuccess: false, data: new Map() };
    renderSection();
    await screen.findByText('Broken Slack');

    expect(state.list).toHaveBeenCalledTimes(2);
  });

  it('shows All projects when a global connection covers every team project and new ones', async () => {
    state.projects = [
      { id: 'team-1', type: 'TEAM' },
      { id: 'team-2', type: 'TEAM' },
      { id: 'personal-1', type: 'PERSONAL' },
    ];
    state.latest = [
      globalRow({
        projectIds: ['team-1', 'team-2'],
        preSelectForNewProjects: true,
      }),
    ];
    setCounts({ total: 1, errorCount: 0 });
    renderSection();

    expect(await screen.findByText(/^Global · All projects · /)).toBeTruthy();
  });

  it('counts projects when a global connection is not added to new projects', async () => {
    state.projects = [{ id: 'team-1', type: 'TEAM' }];
    state.latest = [
      globalRow({ projectIds: ['team-1'], preSelectForNewProjects: false }),
    ];
    setCounts({ total: 1, errorCount: 0 });
    renderSection();

    expect(
      await screen.findByText(
        /^Global · \{count, plural, one \{# project\} other \{# projects\}\} · /,
      ),
    ).toBeTruthy();
  });

  it('shows No projects when a global connection is shared with none', async () => {
    state.projects = [{ id: 'team-1', type: 'TEAM' }];
    state.latest = [
      globalRow({ projectIds: [], preSelectForNewProjects: true }),
    ];
    setCounts({ total: 1, errorCount: 0 });
    renderSection();

    expect(await screen.findByText(/^Global · No projects · /)).toBeTruthy();
  });

  it('links to every connection when more exist than are shown', async () => {
    setCounts({ total: 5, errorCount: 1 });
    renderSection();

    expect(
      await screen.findByText('See all {count} in Connections'),
    ).toBeTruthy();
  });
});
