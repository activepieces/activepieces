import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickupListListTasksAi } from '../src/lib/actions/tasks/clickup-list-list-tasks';
import { clickupListTasksAi } from '../src/lib/actions/tasks/clickup-list-tasks';
import { filterClickupWorkspaceTasks } from '../src/lib/actions/tasks/filter-workspace-tasks';
import { loadOptions, mockClickUp, propsOf, runAction } from './clickup-test-helpers';

const SEARCH_STEPS = [
  ['builder step', filterClickupWorkspaceTasks],
  ['agent step', clickupListTasksAi],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1914: workspace search can include subtasks', () => {
  it.each(SEARCH_STEPS)('%s', async (_name, action) => {
    const option = switchNamed(action, /subtask/i);
    expect(option).toBeDefined();
    const calls = mockClickUp(() => ({ tasks: [] }));
    await runAction(action, { workspace_id: 'w1', [option ?? '']: true });
    expect(String(calls[0].query['subtasks'])).toBe('true');
  });
});

describe('PIE-1991: tags of several spaces load', () => {
  it.each(SEARCH_STEPS)('%s', async (_name, action) => {
    const calls = mockClickUp((call) => ({ tags: [{ name: call.path.split('/')[1] }] }));
    const options = await loadOptions(propsOf(action)['tags'], { workspace_id: 'w1', space_id: ['s1', 's2'] });
    expect(calls.map((call) => call.path).sort()).toEqual(['space/s1/tag', 'space/s2/tag']);
    expect(options.map((option) => option.value).sort()).toEqual(['s1', 's2']);
  });
});

describe('PIE-1992: List List Tasks can include tasks from other lists', () => {
  it('sends include_timl', async () => {
    const option = switchNamed(clickupListListTasksAi, /other lists|multiple lists/i);
    expect(option).toBeDefined();
    const calls = mockClickUp(() => ({ tasks: [] }));
    await runAction(clickupListListTasksAi, { list_id: 'l1', [option ?? '']: true });
    expect(String(calls[0].query['include_timl'])).toBe('true');
  });
});

function switchNamed(action: unknown, pattern: RegExp): string | undefined {
  return Object.entries(propsOf(action)).find(
    ([, prop]) => prop.type === 'CHECKBOX' && pattern.test(prop.displayName)
  )?.[0];
}
