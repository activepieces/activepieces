import {
  AppConnectionType,
  AppConnectionValueForAuthProperty,
} from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { createCommentAction } from '../src/lib/actions/create-comment';
import { createStatusAction } from '../src/lib/actions/create-status';
import { createTaskAction } from '../src/lib/actions/create-task';
import { podioCustomApiCallUrl } from '../src/lib/actions/custom-api-call';
import { updateItemAction } from '../src/lib/actions/update-item';
import { updateTaskAction } from '../src/lib/actions/update-task';
import { podioAuth } from '../src/lib/auth';
import { podioProps } from '../src/lib/common/props';
import { podioUtils } from '../src/lib/common/utils';

const auth: AppConnectionValueForAuthProperty<typeof podioAuth> = {
  type: AppConnectionType.OAUTH2,
  access_token: 'TKN',
  data: {},
  props: {},
};

function stubFetch({
  respond,
  status = 200,
}: {
  respond: (request: { url: string }) => unknown;
  status?: number;
}): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const body = typeof init?.body === 'string' ? init.body : null;
      const method = init?.method ?? 'GET';
      seen.push({ url, body, method });
      return new Response(JSON.stringify(respond({ url })), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    })
  );
  return seen;
}

async function createTask(
  overrides: Partial<CreateTaskProps> = {}
): Promise<Seen[]> {
  const seen = stubFetch({ respond: () => ({ task_id: 1, text: 'Call Pat' }) });
  const propsValue: CreateTaskProps = {
    text: 'Call Pat',
    description: undefined,
    dueDate: undefined,
    dueTime: undefined,
    responsible: {},
    private: false,
    labels: [],
    labelIds: [],
    fileIds: [],
    orgId: undefined,
    spaceId: undefined,
    refType: undefined,
    appId: undefined,
    refId: undefined,
    dueOn: undefined,
    reminder: {},
    recurrence: {},
    externalId: undefined,
    hook: true,
    silent: false,
    ...overrides,
  };
  await createTaskAction.run({
    ...createMockActionContext<typeof createTaskAction.props>({ propsValue }),
    auth,
  });
  return seen;
}

async function taskOptions({ spaceId }: { spaceId: number | undefined }): Promise<Seen[]> {
  const seen = stubFetch({ respond: ({ url }) =>
    url.includes('/user/status') ? { user: { user_id: 99 } } : [] });
  const { server, project, flows, connections } = createMockActionContext({
    propsValue: {},
  });
  await podioProps
    .refId({ required: false })
    .options(
      { auth, refType: 'task', spaceId },
      { server, project, flows, connections }
    );
  return seen;
}

function builderContext() {
  const { server, project, flows, connections } = createMockActionContext({
    propsValue: {},
  });
  return { server, project, flows, connections };
}

async function updateItem(
  overrides: Partial<UpdateItemProps> = {}
): Promise<Seen[]> {
  const seen = stubFetch({ respond: () => ({ revision: 2 }) });
  const propsValue: UpdateItemProps = {
    appId: 3,
    itemId: 4,
    changesNote: undefined,
    appFields: {},
    tags: [],
    fileIds: [],
    externalId: undefined,
    revision: undefined,
    legacyFields: {},
    reminder: {},
    recurrence: {},
    linkedAccountId: undefined,
    ref: {},
    hook: true,
    silent: false,
    ...overrides,
  };
  await updateItemAction.run({
    ...createMockActionContext<typeof updateItemAction.props>({ propsValue }),
    auth,
  });
  return seen;
}

async function updateTask(
  overrides: Partial<UpdateTaskProps> = {}
): Promise<Seen[]> {
  const seen = stubFetch({ respond: () => ({ task_id: 1 }) });
  const propsValue: UpdateTaskProps = {
    taskId: 1,
    changesNote: undefined,
    text: undefined,
    description: undefined,
    dueDate: undefined,
    dueTime: undefined,
    responsible: undefined,
    completed: false,
    private: false,
    labels: [],
    fileIds: [],
    orgId: undefined,
    spaceId: undefined,
    refType: undefined,
    appId: undefined,
    refId: undefined,
    reminder: {},
    hook: true,
    silent: false,
    ...overrides,
  };
  await updateTaskAction.run({
    ...createMockActionContext<typeof updateTaskAction.props>({ propsValue }),
    auth,
  });
  return seen;
}

function sentBody(seen: Seen[]): unknown {
  return JSON.parse(seen[0].body ?? 'null');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('podioUtils step form helpers', () => {
  test.each(['', '  '])(
    'a reminder of %j is not sent',
    (remindDelta) => {
      expect(
        podioUtils.reminder({ value: { remind_delta: remindDelta } })
      ).toBeUndefined();
    }
  );

  test('a reminder that is not a number stops the step', () => {
    expect(() =>
      podioUtils.reminder({ value: { remind_delta: 'soon' } })
    ).toThrow(
      'Reminder remind_delta must be a number of minutes before the due date.'
    );
  });

  test('a typed or zero reminder becomes a number', () => {
    expect(podioUtils.reminder({ value: { remind_delta: '30' } })).toEqual({
      remind_delta: 30,
    });
    expect(podioUtils.reminder({ value: { remind_delta: 0 } })).toEqual({
      remind_delta: 0,
    });
  });

  test('a yearly recurrence is sent without config, a weekly one stops', () => {
    expect(
      podioUtils.recurrence({ value: { name: 'yearly', step: '1' } })
    ).toEqual({ name: 'yearly', step: 1 });
    expect(() =>
      podioUtils.recurrence({ value: { name: 'weekly', step: '1' } })
    ).toThrow('Recurrence needs a config');
  });

  test('a blank recurrence config is left out', () => {
    expect(
      podioUtils.recurrence({ value: { name: 'yearly', config: '  ' } })
    ).toStrictEqual({ name: 'yearly' });
    expect(() =>
      podioUtils.recurrence({ value: { name: 'monthly', config: '  ' } })
    ).toThrow('Recurrence needs a config');
  });

  test('JSON-looking text that does not parse is left alone', () => {
    expect(podioUtils.parseStructured({ value: '[draft] plan' })).toBe(
      '[draft] plan'
    );
    expect(podioUtils.parseStructured({ value: '{oops' })).toBe('{oops');
  });

  test('due date and due on use the Podio formats', () => {
    expect(podioUtils.dueDate({ value: '2026-12-31T00:00:00.000Z' })).toBe(
      '2026-12-31'
    );
    expect(podioUtils.dueOn({ value: '2026-12-31T14:30:00.000Z' })).toBe(
      '2026-12-31 14:30:00'
    );
  });

  test('a numeric embed field value is sent as an embed ID', () => {
    expect(
      podioUtils.formatFieldValues({
        appFields: [{ field_id: 5, type: 'embed', config: { label: 'Link' } }],
        formData: { field_5: '12345' },
      })
    ).toEqual({ 5: { embed: 12345, file: null } });
  });
});

describe('podio app field descriptions', () => {
  test('a full stop separates the app description from the hint', async () => {
    stubFetch({ respond: () => ({
      fields: [
        {
          field_id: 5,
          type: 'location',
          config: { label: 'Address', description: 'Client name' },
        },
      ],
    }) });
    const { server, project, flows, connections } = createMockActionContext({
      propsValue: {},
    });
    const fields = await podioProps
      .itemFields({ required: true })
      .props(
        { auth, appId: 3 },
        { server, project, flows, connections }
      );
    expect(fields['field_5'].description).toBe('Client name. An address.');
  });
});

describe('podio create task', () => {
  test('a fresh step sends no responsible', async () => {
    const seen = await createTask();
    expect(sentBody(seen)).not.toHaveProperty('responsible');
  });

  test('a typed reminder reaches Podio as a number', async () => {
    const seen = await createTask({ reminder: { remind_delta: '30' } });
    expect(sentBody(seen)).toMatchObject({ reminder: { remind_delta: 30 } });
  });
});

describe('podio create status poll', () => {
  test('typed options become a list and the question stays text', async () => {
    const seen = stubFetch({ respond: () => ({ status_id: 1 }) });
    await createStatusAction.run({
      ...createMockActionContext<typeof createStatusAction.props>({
        propsValue: {
          orgId: 1,
          spaceId: 2,
          value: 'Vote',
          fileIds: [],
          embedId: undefined,
          embedUrl: undefined,
          question: { text: '[2026]', options: '["Yes", "No"]' },
          alertInvite: false,
        },
      }),
      auth,
    });
    expect(sentBody(seen)).toMatchObject({
      question: { text: '[2026]', options: ['Yes', 'No'] },
    });
  });
});

describe('podio task reference list', () => {
  test('a workspace filters /task/ by space', async () => {
    const seen = await taskOptions({ spaceId: 7 });
    const url = new URL(seen[seen.length - 1].url);
    expect(url.pathname).toBe('/task/');
    expect(url.searchParams.get('space')).toBe('7');
  });

  test('without a workspace /task/ is filtered by responsible', async () => {
    const seen = await taskOptions({ spaceId: undefined });
    const url = new URL(seen[seen.length - 1].url);
    expect(url.pathname).toBe('/task/');
    expect(url.searchParams.get('responsible')).toBe('99');
  });
});

describe('podio app lists', () => {
  test('without a workspace both app pickers ask for 100 apps', async () => {
    const seen = stubFetch({ respond: () => [] });
    await podioProps
      .appId({ required: true })
      .options({ auth }, builderContext());
    await podioProps
      .refId({ required: false })
      .options({ auth, refType: 'app' }, builderContext());
    expect(seen.map(({ url }) => new URL(url).search)).toEqual([
      '?limit=100',
      '?limit=100',
    ]);
  });

  test('a workspace sends no query', async () => {
    const seen = stubFetch({ respond: () => [] });
    await podioProps
      .appId({ required: true })
      .options({ auth, spaceId: 7 }, builderContext());
    await podioProps
      .refId({ required: false })
      .options({ auth, refType: 'app', spaceId: 7 }, builderContext());
    expect(seen.map(({ url }) => new URL(url).search)).toEqual(['', '']);
  });
});

describe('podio app fields', () => {
  test.each([
    ['create', podioProps.itemFields({ required: true })],
    ['update', podioProps.itemUpdateFields({ required: false })],
  ])('a failed load on %s throws', async (_form, property) => {
    stubFetch({ respond: () => ({ error: 'nope' }), status: 500 });
    await expect(
      property.props({ auth, appId: 3 }, builderContext())
    ).rejects.toThrow('Podio server error');
  });

  test('calculation fields are left out and duration says its unit', async () => {
    stubFetch({ respond: () => ({
      fields: [
        { field_id: 5, type: 'calculation', config: { label: 'Total' } },
        { field_id: 6, type: 'duration', config: { label: 'Time' } },
      ],
    }) });
    const fields = await podioProps
      .itemFields({ required: true })
      .props({ auth, appId: 3 }, builderContext());
    expect(Object.keys(fields)).toEqual(['field_6']);
    expect(fields['field_6'].description).toBe(
      'In seconds, such as 5400 for 1 h 30 min.'
    );
  });

  test('a calculation value is not sent', () => {
    expect(
      podioUtils.formatFieldValues({
        appFields: [
          { field_id: 5, type: 'calculation', config: { label: 'Total' } },
        ],
        formData: { field_5: '12' },
      })
    ).toEqual({});
  });

  test('a money value of zero is sent', () => {
    expect(
      podioUtils.formatFieldValues({
        appFields: [{ field_id: 5, type: 'money', config: { label: 'Price' } }],
        formData: { field_5: { value: 0 } },
      })
    ).toEqual({ 5: { value: '0', currency: 'USD' } });
  });

  test('a web address in a link field stops the step', () => {
    expect(() =>
      podioUtils.formatFieldValues({
        appFields: [{ field_id: 5, type: 'embed', config: { label: 'Link' } }],
        formData: { field_5: 'https://example.com' },
      })
    ).toThrow(
      'The "Link" field needs the ID of a link already added to Podio, not a web address.'
    );
  });
});

describe('podio status reference list', () => {
  test('the stream list becomes status options', async () => {
    const seen = stubFetch({ respond: () => [
      { type: 'item' },
      { type: 'status', data: { status_id: 8, value: 'Shipped' } },
    ] });
    const state = await podioProps
      .refId({ required: false })
      .options({ auth, refType: 'status', spaceId: 7 }, builderContext());
    expect(state.options).toEqual([{ label: 'Shipped', value: 8 }]);
    expect(new URL(seen[0].url).search).toBe('?limit=50');
  });

  test('a stream without statuses says so', async () => {
    stubFetch({ respond: () => [{ type: 'item' }] });
    const state = await podioProps
      .refId({ required: false })
      .options({ auth, refType: 'status', spaceId: 7 }, builderContext());
    expect(state.placeholder).toBe('No status updates found');
  });
});

describe('podio update item', () => {
  test('JSON in Fields by ID is sent as a list or object', async () => {
    const seen = await updateItem({
      legacyFields: { '5': '[1, 2]', '6': '{"value": "text"}' },
    });
    expect(sentBody(seen)).toEqual({
      fields: { '5': [1, 2], '6': { value: 'text' } },
    });
  });

  test.each([{}, { revision: 3 }])(
    'nothing to change (%j) sends no write',
    async (overrides) => {
      const seen = stubFetch({ respond: () => ({}) });
      await expect(updateItem(overrides)).rejects.toThrow(
        'Nothing to update. Fill in at least one field to change.'
      );
      expect(seen.filter(({ method }) => method !== 'GET')).toEqual([]);
    }
  );
});

describe('podio blank labels and files', () => {
  test('update task with only blank values has nothing to update', async () => {
    await expect(
      updateTask({ labels: [' '], fileIds: ['', '  '] })
    ).rejects.toThrow('At least one field must be provided');
  });

  test('update task leaves blank values out', async () => {
    const seen = await updateTask({
      text: 'Call Pat',
      labels: [''],
      fileIds: [' '],
    });
    expect(sentBody(seen)).toEqual({ text: 'Call Pat' });
  });

  test('create task falls back to label IDs and drops blank file IDs', async () => {
    const seen = await createTask({
      labels: ['  '],
      labelIds: ['5', ''],
      fileIds: ['', ' '],
    });
    expect(sentBody(seen)).toMatchObject({ label_ids: ['5'] });
    expect(sentBody(seen)).not.toHaveProperty('labels');
    expect(sentBody(seen)).not.toHaveProperty('file_ids');
  });
});

describe('podio create comment', () => {
  test('auto-invite goes in the query, not the body', async () => {
    const seen = stubFetch({ respond: () => ({ comment_id: 1 }) });
    await createCommentAction.run({
      ...createMockActionContext<typeof createCommentAction.props>({
        propsValue: {
          type: 'item',
          orgId: undefined,
          spaceId: undefined,
          appId: undefined,
          id: 4,
          value: 'Hello',
          fileIds: [],
          embedUrl: undefined,
          embedId: undefined,
          externalId: undefined,
          alertInvite: true,
          hook: true,
          silent: false,
        },
      }),
      auth,
    });
    expect(new URL(seen[0].url).searchParams.get('alert_invite')).toBe('true');
    expect(sentBody(seen)).not.toHaveProperty('alert_invite');
  });
});

describe('podio custom API call URL guard', () => {
  test.each([
    '/org/',
    'https://api.podio.com/org/',
    'https://files.podio.com/1',
  ])('allows %s', (url) => {
    expect(() => podioCustomApiCallUrl.assertAllowed({ url })).not.toThrow();
  });

  test.each([
    'http://api.podio.com/',
    'https://podio.com.evil.example/',
    'https://user:pw@api.podio.com/',
    '//evil.example/',
  ])('refuses %s', (url) => {
    expect(() => podioCustomApiCallUrl.assertAllowed({ url })).toThrow();
  });
});

type CreateTaskProps = Parameters<
  typeof createMockActionContext<typeof createTaskAction.props>
>[0]['propsValue'];

type UpdateItemProps = Parameters<
  typeof createMockActionContext<typeof updateItemAction.props>
>[0]['propsValue'];

type UpdateTaskProps = Parameters<
  typeof createMockActionContext<typeof updateTaskAction.props>
>[0]['propsValue'];

type Seen = { url: string; body: string | null; method: string };
