import { describe, expect, it } from 'vitest';
import { clickupGetListMembers } from '../src/lib/actions/lists/ai-get-list-members';
import { clickupGetTaskMembersAi } from '../src/lib/actions/tasks/clickup-get-task-members';
import { getChannelOutputSchema } from '../src/lib/output-schemas';
import { aiText } from './clickup-test-helpers';

describe('PIE-1974: member steps say who is left out', () => {
  it.each([
    ['Get Task Members', clickupGetTaskMembersAi],
    ['Get List Members', clickupGetListMembers],
  ] as const)('%s', (_name, action) => {
    expect(aiText(action)).toMatch(/directly/i);
    expect(aiText(action)).toMatch(/List Workspace Members/);
  });
});

describe('PIE-1981: Get Channel describes one channel', () => {
  it('uses children, not list items', () => {
    const data = getChannelOutputSchema.fields?.find((field) => field.key === 'data');
    expect(data).toBeDefined();
    expect(data).not.toHaveProperty('listItems');
    expect(data).toHaveProperty('children');
  });
});
