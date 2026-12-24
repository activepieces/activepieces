/**
 * @vitest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AllItemsNavItems } from '@/app/components/sidebar/all-items-nav-items';

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/app/components/sidebar/ap-sidebar-item', () => ({
  ApSidebarItem: ({ label, to }: { label: string; to: string }) => (
    <a href={to}>{label}</a>
  ),
}));

describe('AllItemsNavItems', () => {
  it('links to the cross-project workflows and tables pages', () => {
    render(<AllItemsNavItems />);
    expect(linkTargets()).toEqual([
      ['Workflows', '/all/flows'],
      ['Tables', '/all/tables'],
    ]);
  });
});

function linkTargets(): [string | null, string | null][] {
  return screen
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);
}
