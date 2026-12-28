import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getClickupMessageReactions } from '../src/lib/actions/chat/get-message-reactions';
import { getClickupMessageReplies } from '../src/lib/actions/chat/get-message-replies';
import { createClickupTaskComment } from '../src/lib/actions/comments/create-task-comment';
import { getClickupTaskComments } from '../src/lib/actions/comments/get-task-comments';
import { clickupCommon } from '../src/lib/common';
import { ClickUpCall, loadOptions, mockClickUp, reply, runAction } from './clickup-test-helpers';

const LIST = { space_id: 's1', list_id: 'l1' };
const TASKS = [
  { id: '86b0x1abc', name: 'Write report' },
  { id: '86b0x2abc', name: 'Send invoice' },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Task picker search', () => {
  it('filters by name', async () => {
    mockClickUp(answerTasks);
    const options = await loadOptions(clickupCommon.task_id(), LIST, 'REPORT');
    expect(options.map(({ value }) => value)).toEqual(['86b0x1abc']);
  });

  it('finds a task outside the list by its ID', async () => {
    const calls = mockClickUp(answerTasks);
    const options = await loadOptions(clickupCommon.task_id(), LIST, '86zz9other');
    expect(options).toEqual([{ label: 'Elsewhere', value: '86zz9other' }]);
    expect(calls).toHaveLength(1);
  });

  it('falls back to names when the text is not a task ID', async () => {
    mockClickUp((call) =>
      call.path.startsWith('task/')
        ? reply(404, {})
        : { tasks: [{ id: '86b0x3abc', name: 'Report2026' }], last_page: true }
    );
    const options = await loadOptions(clickupCommon.task_id(), LIST, 'report2026');
    expect(options.map(({ value }) => value)).toEqual(['86b0x3abc']);
  });
});

describe('Task picker requests on a list of 1,000 tasks', () => {
  it('needs few requests to type a word', async () => {
    const calls = mockClickUp(answerLongList);
    for (const term of ['r', 're', 'rep', 'repo', 'repor', 'report']) {
      await loadOptions(clickupCommon.task_id(), LIST, term);
    }
    expect(calls).toHaveLength(12);
  });

  it('says when the list or the search is partial', async () => {
    mockClickUp(answerLongList);
    expect(await placeholderFor(undefined)).toMatch(/First 1,000/);
    expect(await placeholderFor('rep')).toMatch(/First 300/);
    expect(await placeholderFor('re')).toMatch(/at least 3/);
  });

  it('says nothing when the list is complete', async () => {
    mockClickUp(answerTasks);
    expect(await placeholderFor(undefined)).toBeUndefined();
  });
});

it('List picker leaves out archived lists', async () => {
  mockClickUp((call) =>
    call.path.endsWith('/folder')
      ? { folders: [{ id: 'f1', name: 'Work', lists: [{ id: 'a', name: 'Old', archived: true }, { id: 'b', name: 'New', archived: false }] }] }
      : { lists: [] }
  );
  const options = await loadOptions(clickupCommon.list_id(), { space_id: 's1' });
  expect(options).toEqual([{ label: 'Work / New', value: 'b' }]);
});

describe('paging ends', () => {
  it('stops when ClickUp repeats a channel cursor', async () => {
    const calls = mockClickUp(() => ({ data: [{ id: 'c1', name: 'First' }], next_cursor: 'same' }));
    const options = await loadOptions(clickupCommon.channel_id(), { workspace_id: 'w1' });
    expect(options).toHaveLength(1);
    expect(calls).toHaveLength(2);
  });

  it('stops when ClickUp repeats a template page', async () => {
    const calls = mockClickUp(() => ({ templates: [{ id: 'tpl', name: 'Template' }] }));
    const options = await loadOptions(clickupCommon.template_id(), { workspace_id: 'w1' });
    expect(options).toHaveLength(1);
    expect(calls).toHaveLength(2);
  });
});

it.each([
  ['Get Message Replies', getClickupMessageReplies],
  ['Get Message Reactions', getClickupMessageReactions],
] as const)('%s sends a cursor only when given', async (_name, action) => {
  const calls = mockClickUp(() => ({ data: [] }));
  await runAction(action, { workspace_id: 'w1', message_id: 'm1' });
  await runAction(action, { workspace_id: 'w1', message_id: 'm1', cursor: 'next-1' });
  expect(calls.map(({ query }) => query)).toEqual([{}, { cursor: 'next-1' }]);
});

describe('comments', () => {
  it('asks for replies only where there are some, and keeps the rest when one request fails', async () => {
    const calls = mockClickUp((call) => {
      if (call.path === 'comment/1/reply') {
        return reply(500, { err: 'Server broke' });
      }
      return {
        comments: [
          { id: '1', date: '2', reply_count: 1 },
          { id: '2', date: '1', reply_count: 0 },
        ],
      };
    });
    const output = await runAction(getClickupTaskComments, { task_id: 't1' });
    expect(calls.map(({ path }) => path)).toEqual(['task/t1/comment', 'comment/1/reply']);
    expect(output).toMatchObject({
      comments: [
        { id: '1', replies: [], replies_error: expect.stringContaining('Server broke') },
        { id: '2', replies: [] },
      ],
    });
  });

  it('still sends a chosen assignee', async () => {
    const calls = mockClickUp(() => ({ id: 'cm1' }));
    await runAction(createClickupTaskComment, { task_id: 't1', comment: 'Ready', assignee_id: 7 });
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ comment_text: 'Ready', assignee: 7, notify_all: true });
  });
});

async function placeholderFor(searchValue: string | undefined): Promise<string | undefined> {
  const state = await clickupCommon.task_id().options(
    { auth: { type: AppConnectionType.OAUTH2, access_token: 'test-token', data: {} }, ...LIST } as never,
    { searchValue } as never
  );
  return state.placeholder;
}

function answerLongList({ query }: ClickUpCall): unknown {
  const page = Number(query['page']);
  return {
    tasks: Array.from({ length: 100 }, (_, index) => ({ id: `${page}-${index}`, name: 'Report' })),
    last_page: page === 20,
  };
}

function answerTasks({ path }: ClickUpCall): unknown {
  if (path === 'task/86zz9other') {
    return { id: '86zz9other', name: 'Elsewhere' };
  }
  return { tasks: TASKS, last_page: true };
}
