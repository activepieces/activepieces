/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document */
import { fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GlobalConnectionAccessFields } from '@/features/connections/components/global-connection-access-fields';

const state = vi.hoisted(() => {
  const teamAndOwnPersonal = [
    { id: 'team-sales', displayName: 'Sales', type: 'TEAM' },
    { id: 'team-ops', displayName: 'Ops', type: 'TEAM' },
    { id: 'personal-me', displayName: 'My project', type: 'PERSONAL' },
  ];
  return {
    teamAndOwnPersonal,
    everyProject: [
      ...teamAndOwnPersonal,
      { id: 'personal-bob', displayName: "Bob's project", type: 'PERSONAL' },
    ],
  };
});

vi.mock('i18next', () => ({
  t: (key: string) => key,
}));

vi.mock('@/features/projects', () => ({
  getProjectName: (project: { displayName: string }) => project.displayName,
  projectCollectionUtils: {
    useAll: () => ({ data: state.teamAndOwnPersonal }),
    useAllPlatformProjects: () => ({ data: state.everyProject }),
  },
}));

vi.mock('@/components/custom/multi-select-piece-property', () => ({
  MultiSelectPieceProperty: ({
    options,
  }: {
    options: { value: string; label: string }[];
  }) => (
    <ul>
      {options.map((option) => (
        <li key={option.value}>{option.label}</li>
      ))}
    </ul>
  ),
}));

function mountAccessFields() {
  const onChange = vi.fn();
  render(
    <GlobalConnectionAccessFields
      projectIds={[]}
      preSelectForNewProjects={false}
      onChange={onChange}
      placeholder="Add a project"
    />,
  );
  return onChange;
}

describe('GlobalConnectionAccessFields', () => {
  it('shares with every team project when All projects is picked', () => {
    const onChange = mountAccessFields();

    fireEvent.click(screen.getByRole('radio', { name: 'All projects' }));

    expect(onChange).toHaveBeenCalledWith({
      projectIds: ['team-sales', 'team-ops'],
      preSelectForNewProjects: true,
    });
  });

  it('never offers another user personal project', () => {
    mountAccessFields();

    expect(screen.getByText('Sales')).toBeTruthy();
    expect(screen.getByText('My project')).toBeTruthy();
    expect(screen.queryByText("Bob's project")).toBeNull();
  });
});
