/**
 * @vitest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { PlatformNav } from '@/app/components/sidebar/platform';

const plan = vi.hoisted(() => ({ aiProvidersEnabled: false }));
const flags = vi.hoisted(() => ({ edition: 'cloud' }));

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({ platform: { plan } }),
  },
}));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: {
    useFlag: () => ({ data: flags.edition }),
  },
}));

vi.mock('@/hooks/authorization-hooks', () => ({
  useAuthorization: () => ({ checkAccess: () => true }),
}));

vi.mock('@/lib/route-utils', () => ({
  determineDefaultRoute: () => '/',
}));

vi.mock('@/components/ui/scroll-area', () => ({
  ScrollArea: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));

vi.mock('@/components/ui/sidebar-shadcn', () => {
  const Passthrough = ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  );
  return {
    Sidebar: Passthrough,
    SidebarContent: Passthrough,
    SidebarFooter: Passthrough,
    SidebarMenu: Passthrough,
    SidebarHeader: Passthrough,
    SidebarGroup: Passthrough,
    SidebarGroupContent: Passthrough,
    SidebarGroupLabel: Passthrough,
  };
});

vi.mock('@/app/components/sidebar/sidebar-user', () => ({
  SidebarUser: () => null,
}));

vi.mock('@/app/components/sidebar/ap-sidebar-item', () => ({
  ApSidebarItem: ({ label, locked }: { label: string; locked?: boolean }) => (
    <li aria-label={locked ? `${label} locked` : label} />
  ),
}));

function renderSidebar() {
  render(
    <MemoryRouter>
      <ul>
        <PlatformNav />
      </ul>
    </MemoryRouter>,
  );
}

function itemLabels() {
  return screen
    .getAllByRole('listitem')
    .map((item) => item.getAttribute('aria-label'));
}

describe('platform sidebar', () => {
  it('lists every admin page once, with no sub-items', () => {
    plan.aiProvidersEnabled = true;
    flags.edition = 'cloud';

    renderSidebar();

    expect(itemLabels().map((label) => label?.replace(' locked', ''))).toEqual(
      [
        'General',
        'Billing',
        'Members',
        'Projects',
        'Analytics',
        'Apps',
        'Templates',
        'AI',
        'Connections',
        'Sign-in',
        'API keys',
        'Audit log',
        'Secret managers',
        'Embedding',
        'MCP',
        'Health',
        'Worker groups',
      ],
    );
  });

  it('locks AI only when aiProvidersEnabled is off', () => {
    plan.aiProvidersEnabled = false;
    renderSidebar();
    expect(itemLabels()).toContain('AI locked');
  });

  it('leaves AI unlocked when aiProvidersEnabled is on', () => {
    plan.aiProvidersEnabled = true;
    renderSidebar();
    expect(itemLabels()).toContain('AI');
  });
});
