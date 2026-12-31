import { afterEach, describe, expect, it, vi } from 'vitest';
import { setClickupCustomFieldValue } from '../src/lib/actions/custom-fields/set-custom-fields-value';
import { clickupCreateTaskAi } from '../src/lib/actions/tasks/clickup-create-task';
import { createClickupTask } from '../src/lib/actions/tasks/create-task';
import { getClickupTaskByName } from '../src/lib/actions/tasks/get-task-by-name';
import { aiText, mockClickUp, propsOf, reply, runAction } from './clickup-test-helpers';

const OPTIONS = [
  { id: 'opt-blue', name: 'Blue', orderindex: 0 },
  { id: 'opt-red', name: 'Red', orderindex: 1 },
];
const LABELS = [
  { id: 'l1', label: 'Alpha' },
  { id: 'l2', label: 'Paris, France' },
];
const FIELDS = [
  { id: 'drop', name: 'Color', type: 'drop_down', type_config: { options: OPTIONS } },
  { id: 'labels', name: 'Areas', type: 'labels', type_config: { options: LABELS } },
  { id: 'people', name: 'Reviewers', type: 'users', type_config: {} },
  { id: 'related', name: 'Related', type: 'tasks', type_config: {} },
  { id: 'date', name: 'Launch', type: 'date', type_config: {} },
  { id: 'number', name: 'Score', type: 'number', type_config: {} },
  { id: 'money', name: 'Budget', type: 'currency', type_config: {} },
  { id: 'rating', name: 'Rating', type: 'emoji', type_config: {} },
  { id: 'check', name: 'Approved', type: 'checkbox', type_config: {} },
  { id: 'place', name: 'Place', type: 'location', type_config: {} },
  { id: 'text', name: 'Note', type: 'short_text', type_config: {} },
  { id: 'progress', name: 'Progress', type: 'manual_progress', type_config: {} },
];
const MEMBERS = [
  { user: { id: 11, username: 'Jane Doe', email: 'jane.doe@example.com' } },
  { user: { id: 12, username: 'Sam Roe', email: 'sam.roe@example.com' } },
];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('custom field values', () => {
  it.each([
    ['drop', '1', 'opt-red'],
    ['drop', 'opt-red', 'opt-red'],
    ['drop', 'red', 'opt-red'],
    ['labels', 'Alpha', ['l1']],
    ['labels', 'Paris, France', ['l2']],
    ['labels', 'Alpha, l2', ['l1', 'l2']],
    ['people', 'Jane Doe, sam.roe@example.com', { add: [11, 12], rem: [] }],
    ['people', '11', { add: [11], rem: [] }],
    ['people', '{"rem":["Jane Doe"]}', { add: [], rem: [11] }],
    ['related', 'a1,b2', { add: ['a1', 'b2'], rem: [] }],
    ['date', '1798731000000', 1798731000000],
    ['date', '2026-03-10T15:00:00+02:00', Date.UTC(2026, 2, 10, 13)],
    ['date', '2026-03-10 15:00', Date.UTC(2026, 2, 10, 15)],
    ['date', 'soon', 'soon'],
    ['progress', '25', { current: 25 }],
  ])('%s %s', async (field_id, value, expected) => {
    const calls = mockClickUp(answer);
    await setValue({ field_id, value });
    expect(posted(calls)?.body).toEqual({ value: expected });
  });

  const blanks = FIELDS.flatMap(({ id }) => ['', ' '].map((value) => ({ id, value })));
  const savesBlankAsZero = ({ id }: { id: string }) => ['number', 'money', 'rating', 'progress'].includes(id);

  it.each(blanks.filter((blank) => !savesBlankAsZero(blank)))(
    'sends blank text as it is: $id "$value"',
    async ({ id, value }) => {
      const calls = mockClickUp(answer);
      await setValue({ field_id: id, value });
      expect(posted(calls)?.body).toEqual({ value });
    }
  );

  it.each(blanks.filter(savesBlankAsZero))(
    'stops before ClickUp turns blank text into 0: $id "$value"',
    async ({ id, value }) => {
      const calls = mockClickUp(answer);
      await expect(setValue({ field_id: id, value })).rejects.toThrow(/is empty, so nothing was changed/);
      expect(posted(calls)).toBeUndefined();
    }
  );

  it.each(['labels', 'people', 'related'])('sends lone commas as they are: %s', async (field_id) => {
    const calls = mockClickUp(answer);
    await setValue({ field_id, value: ' , ' });
    expect(posted(calls)?.body).toEqual({ value: ' , ' });
  });

  it.each(
    ['America/New_York', 'Pacific/Auckland'].flatMap((timezone) =>
      ['2026-03-10', '2026-03-10T00:00:00.000Z'].map((value) => ({ timezone, value }))
    )
  )('keeps the calendar day of $value in $timezone', async ({ timezone, value }) => {
    const calls = mockClickUp((call) => (call.path === 'user' ? { user: { timezone } } : answer(call)));
    await setValue({ field_id: 'date', value });
    await runAction(createClickupTask, { list_id: 'l1', name: 'Demo', custom_fields: { date: value } });
    const [set, created] = calls.filter((call) => call.method === 'POST');
    expect(dayIn(timezone, set.body?.['value'])).toBe('2026-03-10');
    expect(created.body?.['custom_fields']).toEqual([{ id: 'date', value: set.body?.['value'] }]);
  });

  it('keeps midnight UTC when Include Time is on', async () => {
    const calls = mockClickUp(answer);
    await setValue({ field_id: 'date', value: '2026-03-10T00:00:00Z', include_time: true });
    expect(posted(calls)?.body).toEqual({ value: Date.UTC(2026, 2, 10), value_options: { time: true } });
  });

  it.each([
    ['2026-03-10 15:00', '2026-03-10T19:00:00Z'],
    ['2026-01-10T15:00:30', '2026-01-10T20:00:30Z'],
    ['2026-03-10T15:00:00+02:00', '2026-03-10T13:00:00Z'],
  ])('reads %s in the time zone of the user unless it has its own', async (value, expected) => {
    const calls = mockClickUp((call) =>
      call.path === 'user' ? { user: { timezone: 'America/New_York' } } : answer(call)
    );
    await setValue({ field_id: 'date', value, include_time: true });
    expect(posted(calls)?.body?.['value']).toBe(Date.parse(expected));
  });

  describe('dropdown whose options are numbers', () => {
    const options = ['1', '2', '3'].map((name, orderindex) => ({ id: `opt-${name}`, name, orderindex }));
    const rating = () => ({ fields: [{ ...FIELDS[0], type_config: { options } }] });

    it('stops when the value is one option and the position of another', async () => {
      const calls = mockClickUp(rating);
      const message = /opt-2 for "2", or opt-3 for "3"/;
      await expect(setValue({ field_id: 'drop', value: '2' })).rejects.toThrow(message);
      await expect(
        runAction(createClickupTask, { list_id: 'l1', name: 'Demo', custom_fields: { drop: '2' } })
      ).rejects.toThrow(message);
      expect(posted(calls)).toBeUndefined();
    });

    it.each([
      ['0', 'opt-1'],
      ['3', 'opt-3'],
      ['opt-2', 'opt-2'],
    ])('accepts %s', async (value, expected) => {
      const calls = mockClickUp(rating);
      await setValue({ field_id: 'drop', value });
      expect(posted(calls)?.body).toEqual({ value: expected });
    });
  });

  it('says that people and linked tasks are added', () => {
    expect(propsOf(setClickupCustomFieldValue)['value'].description).toMatch(/linked tasks are added/);
    expect(aiText(setClickupCustomFieldValue)).not.toMatch(/overwrites/);
  });

  it('names the options when a dropdown value is unknown', async () => {
    const calls = mockClickUp(answer);
    await expect(setValue({ field_id: 'drop', value: 'Green' })).rejects.toThrow(/Color.*Blue, Red/);
    expect(posted(calls)).toBeUndefined();
  });

  it('asks for an ID when two options share a name', async () => {
    const options = [...OPTIONS, { id: 'opt-red-2', name: 'Red', orderindex: 2 }];
    const calls = mockClickUp(() => ({ fields: [{ ...FIELDS[0], type_config: { options } }] }));
    await expect(setValue({ field_id: 'drop', value: 'Red' })).rejects.toThrow(/opt-red, opt-red-2/);
    expect(posted(calls)).toBeUndefined();
  });

  it('names the members when a person is unknown', async () => {
    mockClickUp(answer);
    await expect(setValue({ field_id: 'people', value: 'Nobody' })).rejects.toThrow(/Jane Doe, Sam Roe/);
  });

  it('reads the field from the task when no list is chosen', async () => {
    const calls = mockClickUp((call) => (call.path === 'task/t1' ? { custom_fields: FIELDS } : {}));
    await runAction(setClickupCustomFieldValue, { task_id: 't1', field_id: 'drop', value: 'Blue' });
    expect(posted(calls)?.body).toEqual({ value: 'opt-blue' });
  });

  it('sends the value as typed when the field cannot be read', async () => {
    const calls = mockClickUp((call) => (call.method === 'GET' ? reply(403, {}) : {}));
    await setValue({ field_id: 'drop', value: '1' });
    expect(posted(calls)?.body).toEqual({ value: '1' });
  });

  it('leaves out empty custom fields without reading the list', async () => {
    const calls = mockClickUp(answer);
    await runAction(createClickupTask, { list_id: 'l1', name: 'Demo', custom_fields: { drop: '', labels: null } });
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ name: 'Demo' });
  });

  it('creates the task without the custom fields that hold only spaces', async () => {
    const calls = mockClickUp(answer);
    await runAction(createClickupTask, {
      list_id: 'l1',
      name: 'Demo',
      custom_fields: { number: ' ', progress: '  ', drop: 'Blue' },
    });
    expect(calls.find((call) => call.path === 'list/l1/task')?.body).toEqual({
      name: 'Demo',
      custom_fields: [{ id: 'drop', value: 'opt-blue' }],
    });
  });
});

describe('requests of one run', () => {
  const input = {
    workspace_id: 'w1',
    list_id: 'l1',
    name: 'Demo',
    due_date: '2026-03-10T00:00:00.000Z',
    custom_fields: { date: '2026-03-11', people: 'Jane Doe' },
  };

  it('looks each thing up once', async () => {
    const calls = mockClickUp(answer);
    await runAction(createClickupTask, input);
    expect(calls.map((call) => call.path).sort()).toEqual(['list/l1/field', 'list/l1/task', 'team', 'user']);
  });

  it.each(['user', 'list/l1/field', 'team', 'list/l1/task'])('tries %s again after a 429', async (path) => {
    vi.useFakeTimers();
    let limited = true;
    const calls = mockClickUp((call) => {
      if (call.path === path && limited) {
        limited = false;
        return reply(429, {});
      }
      return answer(call);
    });
    await settle(runAction(createClickupTask, input));
    expect(calls.filter((call) => call.path === path)).toHaveLength(2);
    expect(calls.at(-1)?.body?.['custom_fields']).toContainEqual({ id: 'people', value: { add: [11], rem: [] } });
  });

  it.each(['user', 'list/l1/field'])('fails without creating the task when %s stays limited', async (path) => {
    vi.useFakeTimers();
    const calls = mockClickUp((call) => (call.path === path ? reply(429, {}) : answer(call)));
    await expect(settle(runAction(createClickupTask, input))).rejects.toThrow();
    expect(posted(calls)).toBeUndefined();
  });
});

describe('task dates', () => {
  it.each([
    ['yes', '2026-03-10T00:00:00.000Z', true],
    [true, '2026-03-10T00:00:00.000Z', true],
    ['no', '2026-03-10T15:00:00.000Z', false],
    [false, '2026-03-10T15:00:00.000Z', false],
  ])('%j sends %s unchanged', async (due_date_time, due_date, expected) => {
    const calls = mockClickUp(answer);
    await runAction(clickupCreateTaskAi, { list_id: 'l1', name: 'Demo', due_date, due_date_time });
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ name: 'Demo', due_date: Date.parse(due_date), due_date_time: expected });
  });

  it.each([[reply(403, {})], [{ user: { timezone: 'Nowhere/Else' } }]])(
    'still creates the task when the time zone is unusable',
    async (userAnswer) => {
      const calls = mockClickUp((call) => (call.path === 'user' ? userAnswer : {}));
      await runAction(createClickupTask, { list_id: 'l1', name: 'Demo', due_date: '2026-03-10T00:00:00.000Z' });
      expect(posted(calls)?.body?.['due_date']).toBe(Date.UTC(2026, 2, 10, 12));
    }
  );
});

describe('time zone lookup that breaks', () => {
  const dated = { list_id: 'l1', name: 'Demo', due_date: '2026-03-10T00:00:00.000Z' };

  it('tries again and keeps the chosen day', async () => {
    vi.useFakeTimers();
    let broken = true;
    const calls = mockClickUp((call) => {
      if (call.path !== 'user') {
        return {};
      }
      const result = broken ? reply(500, {}) : { user: { timezone: 'Pacific/Auckland' } };
      broken = false;
      return result;
    });
    await settle(runAction(createClickupTask, dated));
    expect(dayIn('Pacific/Auckland', posted(calls)?.body?.['due_date'])).toBe('2026-03-10');
  });

  it('stops before saving a wrong day', async () => {
    vi.useFakeTimers();
    const calls = mockClickUp((call) => (call.path === 'user' ? reply(500, {}) : {}));
    await expect(settle(runAction(createClickupTask, dated))).rejects.toThrow(/time zone.*nothing was changed/);
    expect(posted(calls)).toBeUndefined();
  });

  it('does not matter for a task without dates', async () => {
    const calls = mockClickUp((call) => (call.path === 'user' ? reply(500, {}) : {}));
    await runAction(createClickupTask, { list_id: 'l1', name: 'Demo' });
    expect(calls.map((call) => call.path)).toEqual(['list/l1/task']);
  });
});

describe('Get Task by Name', () => {
  const closed = { id: 'closed', name: 'Demo', status: { type: 'closed' } };
  const open = { id: 'open', name: 'Demo', status: { type: 'open' }, list: { id: 'l1' } };

  it.each([
    { pages: [[closed], [open]], expected: 'open' },
    { pages: [[closed], []], expected: 'closed' },
  ])('returns the $expected task', async ({ pages, expected }) => {
    mockClickUp((call) => ({ tasks: pages[Number(call.query['page'])] ?? [] }));
    expect(await runAction(getClickupTaskByName, { list_id: 'l1', task_name: 'Demo' })).toMatchObject({ id: expected });
  });

  it('fails when a later page fails, even with a closed match', async () => {
    mockClickUp((call) => (call.query['page'] === '0' ? { tasks: [closed] } : reply(500, {})));
    await expect(findDemo()).rejects.toThrow();
  });

  it('fails when a page fails before any match', async () => {
    mockClickUp((call) => (call.query['page'] === '0' ? { tasks: [{ id: 'x', name: 'Other' }] } : reply(500, {})));
    await expect(findDemo()).rejects.toThrow();
  });

  it('stops after 100 pages', async () => {
    const calls = mockClickUp(() => ({ tasks: [{ id: 'x', name: 'Other' }] }));
    await expect(findDemo()).rejects.toThrow(/first 10,000 tasks/);
    expect(calls).toHaveLength(100);
  });
});

function setValue(input: { field_id: string; value: string; include_time?: boolean }): Promise<unknown> {
  return runAction(setClickupCustomFieldValue, { workspace_id: 'w1', list_id: 'l1', task_id: 't1', ...input });
}

function findDemo(): Promise<unknown> {
  return runAction(getClickupTaskByName, { list_id: 'l1', task_name: 'Demo' });
}

async function settle(run: Promise<unknown>): Promise<unknown> {
  const outcome = run.then(
    (value) => () => value,
    (error) => () => {
      throw error;
    }
  );
  await vi.runAllTimersAsync();
  return (await outcome)();
}

function dayIn(timeZone: string, epoch: unknown): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(Number(epoch))
  );
}

function posted(calls: ReturnType<typeof mockClickUp>) {
  return calls.find((call) => call.method === 'POST');
}

function answer(call: { path: string }): unknown {
  if (call.path.endsWith('/field')) {
    return { fields: FIELDS };
  }
  return call.path === 'team' ? { teams: [{ id: 'w1', members: MEMBERS }] } : {};
}
