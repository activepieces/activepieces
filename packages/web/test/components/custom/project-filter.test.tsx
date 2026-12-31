/**
 * @vitest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ProjectFilter } from '@/components/custom/project-filter';

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/components/custom/searchable-select', () => ({
  SearchableSelect: ({ options }: { options: { label: string }[] }) => (
    <ul>
      {options.map((option) => (
        <li key={option.label}>{option.label}</li>
      ))}
    </ul>
  ),
}));

describe('ProjectFilter', () => {
  it('renders nothing with fewer than two projects', () => {
    render(
      <ProjectFilter
        projects={[{ id: 'p1', name: 'Marketing' }]}
        value="all"
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryAllByRole('listitem')).toEqual([]);
  });

  it('lists All projects first, then each project', () => {
    render(
      <ProjectFilter
        projects={[
          { id: 'p1', name: 'Marketing' },
          { id: 'p2', name: 'Sales' },
        ]}
        value="all"
        onChange={vi.fn()}
      />,
    );
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['All projects', 'Marketing', 'Sales']);
  });
});
