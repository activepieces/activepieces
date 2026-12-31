import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClickupTaskFromTemplate } from '../src/lib/actions/tasks/create-task-from-template';
import { loadOptions, mockClickUp, propsOf } from './clickup-test-helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1994: the Template picker loads every page', () => {
  it('goes on until a page is empty', async () => {
    mockClickUp((call) => {
      const page = Number(call.query['page']);
      return { templates: page < 2 ? [{ id: `tpl-${page}`, name: `Template ${page}` }] : [] };
    });
    const options = await loadOptions(propsOf(createClickupTaskFromTemplate)['template_id'], {
      workspace_id: 'w1',
      space_id: 's1',
      list_id: 'l1',
    });
    expect(options.map((option) => option.value)).toEqual(['tpl-0', 'tpl-1']);
  });
});
