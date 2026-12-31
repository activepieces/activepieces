import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickupCreateTaskComment } from '../src/lib/actions/comments/clickup-create-task-comment';
import { clickupGetTaskComments } from '../src/lib/actions/comments/clickup-get-task-comments';
import { getClickupTaskComments } from '../src/lib/actions/comments/get-task-comments';
import { aiText, mockClickUp, runAction } from './clickup-test-helpers';

const READ_STEPS = [
  ['builder step', getClickupTaskComments],
  ['agent step', clickupGetTaskComments],
] as const;
const COMMENTS = Array.from({ length: 27 }, (_, index) => ({
  id: String(100 - index),
  comment_text: `Note ${index}`,
  date: String(1767225600000 - index * 1000),
  reply_count: 0,
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1973: every comment page is read', () => {
  it.each(READ_STEPS)('%s', async (_name, action) => {
    mockClickUp((call) => {
      const start = COMMENTS.findIndex((comment) => comment.id === call.query['start_id']) + 1;
      return { comments: COMMENTS.slice(start, start + 25) };
    });
    const output = JSON.stringify(await runAction(action, { task_id: 't1' }));
    expect(COMMENTS.filter((comment) => output.includes(`"${comment.comment_text}"`))).toHaveLength(27);
  });
});

describe('PIE-1984: replies in threads are part of the result', () => {
  it.each(READ_STEPS)('%s', async (_name, action) => {
    mockClickUp((call) =>
      call.path === 'comment/100/reply'
        ? { comments: [{ id: '200', comment_text: 'A reply', date: '1767225700000' }] }
        : { comments: [{ id: '100', comment_text: 'Parent', date: '1767225600000', reply_count: 1 }] }
    );
    const output = JSON.stringify(await runAction(action, { task_id: 't1' }));
    expect(output).toContain('Parent');
    expect(output).toContain('A reply');
  });

  it.each([
    ['Create Task Comment (AI)', clickupCreateTaskComment],
    ['Get Task Comments (AI)', clickupGetTaskComments],
  ] as const)('%s names no step that does not exist', (_name, action) => {
    expect(aiText(action)).not.toMatch(/(Get|Create) Threaded Comment/);
  });
});
