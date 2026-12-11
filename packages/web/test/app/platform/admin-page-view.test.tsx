/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { ApEdition, TelemetryEventName } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter, useRoutes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const capture = vi.fn();
let ssoEnabled = true;

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/components/providers/telemetry-provider', () => ({
  useTelemetry: () => ({ capture }),
}));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: { plan: { ssoEnabled, managePiecesEnabled: true } },
    }),
  },
}));
vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: ApEdition.CLOUD }) },
}));
vi.mock('@/hooks/authorization-hooks', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsPlatformAdmin: () => true,
}));
vi.mock('@/app/guards/platform-admin-guard', () => ({
  PlatformAdminGuard: ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  ),
}));
vi.mock('@/app/components/page-title', () => ({
  PageTitle: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));
vi.mock('@/app/routes/platform/projects', () => ({
  default: () => <div>projects</div>,
}));
vi.mock('@/app/routes/platform/infra/health', () => ({
  default: ({ section }: { section: string }) => <div>{section} health</div>,
}));
vi.mock('@/app/routes/platform/security/sso', () => ({
  SSOPage: () => <div>sso</div>,
}));
vi.mock(
  '@/app/routes/platform/setup/pieces/piece-sets/piece-set-details-page',
  () => ({ PieceSetDetailsPage: () => <div>piece set</div> }),
);

import {
  platformLegacyRoutes,
  platformRoutes,
} from '@/app/routes/platform-routes';

const PlatformRoutes = () =>
  useRoutes([...platformRoutes, ...platformLegacyRoutes]);

const visit = (url: string) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[url]}>
        <PlatformRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const capturedViews = () =>
  capture.mock.calls
    .map(([event]) => event)
    .filter(
      (event) => event.name === TelemetryEventName.PLATFORM_ADMIN_PAGE_VIEWED,
    )
    .map((event) => event.payload);

beforeEach(() => {
  ssoEnabled = true;
  capture.mockClear();
});

describe('admin page view telemetry', () => {
  it('names the page by its route, never by the id in the URL', async () => {
    visit('/settings/org/apps/sets/ps_42');
    expect(await screen.findByText('piece set')).toBeDefined();
    await waitFor(() =>
      expect(capturedViews()).toEqual([
        { page: '/settings/org/apps/sets/:id', locked: false },
      ]),
    );
  });

  it('counts only the page an old /platform link redirects to', async () => {
    visit('/platform/projects');
    expect(await screen.findByText('projects')).toBeDefined();
    await waitFor(() =>
      expect(capturedViews()).toEqual([
        { page: '/settings/org/spaces', locked: false },
      ]),
    );
  });

  it('counts only the sub-page a released ?tab= link redirects to', async () => {
    visit('/settings/system/health?tab=runs');
    expect(await screen.findByText('runs health')).toBeDefined();
    await waitFor(() =>
      expect(capturedViews()).toEqual([
        { page: '/settings/system/health/runs', locked: false },
      ]),
    );
  });

  it('counts only the page an old folder URL redirects to', async () => {
    visit('/platform/security/sso');
    expect(await screen.findByText('sso')).toBeDefined();
    await waitFor(() =>
      expect(capturedViews()).toEqual([
        { page: '/settings/org/sign-in', locked: false },
      ]),
    );
  });

  it('marks a page shown under the sample overlay as locked', async () => {
    ssoEnabled = false;
    visit('/settings/org/sign-in');
    expect(await screen.findByText('sso')).toBeDefined();
    await waitFor(() =>
      expect(capturedViews()).toEqual([
        { page: '/settings/org/sign-in', locked: true },
      ]),
    );
  });
});
