/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ProjectPickerCard } from '@/app/routes/chat-with-ai/components/project-picker-card';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? '')),
}));

vi.mock('@/hooks/user-hooks', () => ({
  userHooks: { useCurrentUser: () => ({ data: { id: 'user-1' } }) },
}));

vi.mock('@/features/projects', () => ({
  getProjectName: (project: { displayName: string }) => project.displayName,
  projectCollectionUtils: {
    useAll: () => ({
      data: Array.from({ length: 8 }, (_, i) => ({
        id: `project-${i}`,
        displayName: i === 0 ? 'Northwind Trading' : `Team ${i}`,
        type: 'TEAM',
        ownerId: 'user-1',
      })),
    }),
  },
}));

const picker = {
  question: 'Which project should own this automation?',
  suggestedProjects: [{ id: 'project-5', name: 'Team 5' }],
};

describe('project picker', () => {
  it('keeps the picked project when a search hides it', () => {
    const onResolve = vi.fn();
    render(<ProjectPickerCard picker={picker} onResolve={onResolve} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Team 3' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search projects' }), {
      target: { value: 'north' },
    });
    expect(
      screen
        .getAllByRole('radio')
        .map((row) => [row.textContent, row.getAttribute('aria-checked')]),
    ).toEqual([
      ['Team 3', 'true'],
      ['Northwind Trading', 'false'],
      ['Something else…', 'false'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Use this project' }));

    expect(onResolve).toHaveBeenCalledWith({
      projectId: 'project-3',
      projectName: 'Team 3',
    });
  });

  it('sends the top match, not the suggested project, on Enter in the search', () => {
    const onResolve = vi.fn();
    render(<ProjectPickerCard picker={picker} onResolve={onResolve} />);

    const search = screen.getByRole('textbox', { name: 'Search projects' });
    fireEvent.change(search, { target: { value: 'north' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(onResolve).toHaveBeenCalledWith({
      projectId: 'project-0',
      projectName: 'Northwind Trading',
    });
  });

  it('lets an IME finish its text on Enter in the search', () => {
    const onResolve = vi.fn();
    render(<ProjectPickerCard picker={picker} onResolve={onResolve} />);

    const search = screen.getByRole('textbox', { name: 'Search projects' });
    fireEvent.change(search, { target: { value: 'north' } });
    fireEvent.keyDown(search, { key: 'Enter', isComposing: true });

    expect(onResolve).not.toHaveBeenCalled();
  });

  it('sends the focused row on Enter, not an earlier pick', () => {
    const onResolve = vi.fn();
    render(<ProjectPickerCard picker={picker} onResolve={onResolve} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Team 3' }));
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Team 4' }), {
      key: 'Enter',
    });

    expect(onResolve).toHaveBeenCalledWith({
      projectId: 'project-4',
      projectName: 'Team 4',
    });
  });

  it("titles the card with the AI's question", () => {
    render(<ProjectPickerCard picker={picker} onResolve={vi.fn()} />);

    expect(
      screen.getByRole('radiogroup', {
        name: 'Which project should own this automation?',
      }),
    ).toBeTruthy();
  });

  it('picks the suggested project first and answers a typed name as a name only', () => {
    const onResolve = vi.fn();
    render(<ProjectPickerCard picker={picker} onResolve={onResolve} />);

    screen.getByRole('radio', { name: 'Team 5', checked: true });

    fireEvent.click(screen.getByText('Something else…'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Something else…' }), {
      target: { value: 'Marketing ops' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use this project' }));

    expect(onResolve).toHaveBeenCalledWith({ projectName: 'Marketing ops' });
  });
});
