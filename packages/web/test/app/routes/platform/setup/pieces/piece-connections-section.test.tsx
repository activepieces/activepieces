/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document */
import { PieceMetadataModel } from '@activepieces/pieces-framework';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';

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
    projects: [],
    projectIds: [],
    flowIds: [],
    owner: null,
  });
  return {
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
    navigate: vi.fn(),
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
  projectHooks: { useProjectsForPlatforms: () => ({ data: [] }) },
}));

vi.mock('@/features/platform-admin/api/platform-app-connections-api', () => ({
  platformAppConnectionsApi: {
    list: async ({ status }: { status?: string[] }) => ({
      data: status ? [state.broken] : [state.healthy],
      next: null,
    }),
  },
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

async function showSection() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PieceConnectionsSection piece={slack} total={2} />
    </QueryClientProvider>,
  );
  await screen.findByText('Broken Slack');
}

describe('PieceConnectionsSection', () => {
  it('links an error row with the filters of the error query', async () => {
    await showSection();

    fireEvent.click(screen.getByText('Broken Slack'));

    expect(state.navigate).toHaveBeenCalledWith(
      '/platform/connections?pieceName=%40activepieces%2Fpiece-slack&connectionId=conn-broken&status=ERROR',
    );
  });

  it('links a healthy row with the piece filter only', async () => {
    await showSection();

    fireEvent.click(screen.getByText('Team Slack'));

    expect(state.navigate).toHaveBeenCalledWith(
      '/platform/connections?pieceName=%40activepieces%2Fpiece-slack&connectionId=conn-ok',
    );
  });
});
