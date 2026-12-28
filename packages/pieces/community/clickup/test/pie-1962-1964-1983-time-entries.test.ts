import { afterEach, describe, expect, it, vi } from 'vitest';
import { filterClickupWorkspaceTimeEntries } from '../src/lib/actions/tasks/filter-workspace-time-entries';
import { clickupListTimeEntries } from '../src/lib/actions/time-tracking/list-time-entries';
import { aiText, mockClickUp, propsOf, runAction } from './clickup-test-helpers';

const LIST_STEPS = [
  ['builder step', filterClickupWorkspaceTimeEntries],
  ['agent step', clickupListTimeEntries],
] as const;
const DAY = 24 * 60 * 60 * 1000;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1962: the folder filter reaches ClickUp', () => {
  it.each(LIST_STEPS)('%s', async (_name, action) => {
    const calls = mockClickUp(() => ({ data: [] }));
    await runAction(action, { workspace_id: 'w1', folder_id: 'f1' });
    expect(calls[0].query['folder_id']).toBe('f1');
    expect(calls[0].query).not.toHaveProperty('project_id');
  });
});

describe('PIE-1983: an End Date alone gets a Start Date 30 days earlier', () => {
  it.each(LIST_STEPS)('%s', async (_name, action) => {
    const calls = mockClickUp(() => ({ data: [] }));
    const end = Date.UTC(2026, 0, 31);
    await runAction(action, { workspace_id: 'w1', end_date: new Date(end).toISOString() });
    expect(Number(calls[0].query['end_date'])).toBe(end);
    expect(Number(calls[0].query['start_date'])).toBe(end - 30 * DAY);
  });
});

describe('PIE-1964: the agent text states the defaults', () => {
  it('names the 30 day window', () => {
    expect(aiText(clickupListTimeEntries)).toMatch(/30 days/);
  });

  it('says that Assignee is the person who logged the time', () => {
    expect(propsOf(clickupListTimeEntries)['assignee'].description ?? '').toMatch(/logged|tracked/i);
  });
});
