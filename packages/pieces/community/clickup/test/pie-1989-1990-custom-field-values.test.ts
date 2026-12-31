import { afterEach, describe, expect, it, vi } from 'vitest';
import { setClickupCustomFieldValue } from '../src/lib/actions/custom-fields/set-custom-fields-value';
import { clickupCreateTaskAi } from '../src/lib/actions/tasks/clickup-create-task';
import { createClickupSubtask } from '../src/lib/actions/tasks/create-subtask';
import { createClickupTask } from '../src/lib/actions/tasks/create-task';
import { loadFields, mockClickUp, propsOf, runAction } from './clickup-test-helpers';

const CREATE_STEPS = [
  ['Create Task', createClickupTask],
  ['Create Subtask', createClickupSubtask],
  ['Create Task (AI)', clickupCreateTaskAi],
] as const;
const FIELDS = [
  { id: 'f-labels', name: 'Areas', type: 'labels', type_config: { options: [{ id: 'lab-a', label: 'Alpha' }] } },
  { id: 'f-users', name: 'Reviewers', type: 'users', type_config: {} },
  { id: 'f-number', name: 'Score', type: 'number', type_config: {} },
  { id: 'f-check', name: 'Approved', type: 'checkbox', type_config: {} },
  { id: 'f-text', name: 'Note', type: 'short_text', type_config: {} },
  {
    id: 'f-drop',
    name: 'Color',
    type: 'drop_down',
    type_config: {
      options: [
        { id: 'opt-blue', name: 'Blue', orderindex: 0 },
        { id: 'opt-red', name: 'Red', orderindex: 1 },
      ],
    },
  },
];
const VALUES: [string, string, unknown][] = [
  ['f-labels', '["lab-a"]', ['lab-a']],
  ['f-users', '{"add":[11],"rem":[]}', { add: [11], rem: [] }],
  ['f-number', '42', 42],
  ['f-check', 'true', true],
  ['f-text', '42', '42'],
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1989: custom field values go out in the shape ClickUp documents', () => {
  it.each(VALUES)('Set Custom Field Value %s', async (field_id, value, expected) => {
    const calls = mockClickUp(answer);
    await runAction(setClickupCustomFieldValue, {
      workspace_id: 'w1',
      space_id: 's1',
      list_id: 'l1',
      task_id: 't1',
      field_id,
      value,
    });
    expect(calls.find((call) => call.method === 'POST')?.body?.['value']).toEqual(expected);
  });

  it.each(CREATE_STEPS)('%s', async (_name, action) => {
    const calls = mockClickUp(answer);
    await runAction(action, {
      list_id: 'l1',
      task_id: 'p1',
      name: 'Demo',
      custom_fields: Object.fromEntries(VALUES.map(([id, value]) => [id, value])),
    });
    expect(calls.find((call) => call.method === 'POST')?.body?.['custom_fields']).toEqual(
      VALUES.map(([id, , value]) => ({ id, value }))
    );
  });
});

describe('PIE-1990: the dropdown field itself names its options', () => {
  it.each(CREATE_STEPS)('%s', async (_name, action) => {
    mockClickUp(answer);
    const fields = await loadFields(propsOf(action)['custom_fields'], { list_id: 'l1', task_id: 'p1' });
    expect(fields).toHaveProperty('f-drop');
    expect(fields['f-drop'].description ?? '').toContain('Blue');
    expect(fields['f-drop'].description ?? '').toContain('Red');
  });
});

function answer(call: { method: string; path: string }): unknown {
  return call.method === 'GET' && call.path.endsWith('/field') ? { fields: FIELDS } : {};
}
