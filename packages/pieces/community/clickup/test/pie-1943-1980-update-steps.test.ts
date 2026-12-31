import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickupUpdateChecklistItem } from '../src/lib/actions/checklists/update-checklist-item';
import { clickupUpdateList } from '../src/lib/actions/lists/ai-update-list';
import { clickupUpdateTaskAi } from '../src/lib/actions/tasks/clickup-update-task';
import { updateClickupTask } from '../src/lib/actions/tasks/update-task';
import { clickupUpdateTimeEntry } from '../src/lib/actions/time-tracking/update-time-entry';
import { mockClickUp, propsOf, runAction } from './clickup-test-helpers';

const UPDATE_STEPS = [
  ['Update Task', updateClickupTask],
  ['Update Task (AI)', clickupUpdateTaskAi],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1943: Update Task can send Markdown', () => {
  it.each(UPDATE_STEPS)('%s', async (_name, action) => {
    const markdownSwitch = Object.entries(propsOf(action)).find(
      ([, prop]) => prop.type === 'CHECKBOX' && /markdown/i.test(prop.displayName)
    )?.[0];
    expect(markdownSwitch).toBeDefined();
    const calls = mockClickUp(() => ({ id: 't1' }));
    await runAction(action, { task_id: 't1', description: '**Bold**', [markdownSwitch ?? '']: true });
    const body = calls.find((call) => call.method === 'PUT')?.body;
    expect(body?.['markdown_content']).toBe('**Bold**');
    expect(body?.['description']).toBeUndefined();
  });
});

describe('PIE-1980: values can be removed', () => {
  it('Update Checklist Item can send null for assignee and parent', async () => {
    const clearing = Object.entries(propsOf(clickupUpdateChecklistItem)).filter(
      ([, prop]) => prop.type === 'CHECKBOX' && /remove|clear|unassign|top level/i.test(prop.displayName)
    );
    expect(clearing).toHaveLength(2);
    const calls = mockClickUp(() => ({}));
    await runAction(clickupUpdateChecklistItem, {
      checklist_id: 'c1',
      checklist_item_id: 'i1',
      ...Object.fromEntries(clearing.map(([name]) => [name, true])),
    });
    expect(calls[0].body).toEqual({ assignee: null, parent: null });
  });

  it.each(UPDATE_STEPS)('%s says how to clear the description', (_name, action) => {
    expect(propsOf(action)['description'].description ?? '').toMatch(/single space/i);
  });

  it('Update List and Update Time Entry say how to clear their text', () => {
    expect(propsOf(clickupUpdateList)['content'].description).toMatch(/single space/i);
    expect(propsOf(clickupUpdateTimeEntry)['description'].description).toMatch(/single space/i);
  });

  it('Update List sends the space, which ClickUp stores as empty', async () => {
    const calls = mockClickUp(() => ({}));
    await runAction(clickupUpdateList, { list_id: 'l1', content: ' ' });
    expect(calls[0].body?.['content']).toBe(' ');
  });

  it('Update Time Entry sends empty text for a space, because ClickUp would store the space', async () => {
    const calls = mockClickUp(() => ({}));
    await runAction(clickupUpdateTimeEntry, { workspace_id: 'w1', timer_id: 'e1', description: ' ' });
    expect(calls[0].body).toEqual({ description: '' });
  });

  it('Update Time Entry keeps the description when the input is null', async () => {
    const calls = mockClickUp(() => ({}));
    await runAction(clickupUpdateTimeEntry, { workspace_id: 'w1', timer_id: 'e1', description: null, billable: 'true' });
    expect(calls[0].body).toEqual({ billable: true });
  });
});
