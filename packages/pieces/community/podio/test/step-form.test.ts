import {
  AppConnectionType,
  AppConnectionValueForAuthProperty,
} from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { createStatusAction } from '../src/lib/actions/create-status';
import { createTaskAction } from '../src/lib/actions/create-task';
import { podioCustomApiCallUrl } from '../src/lib/actions/custom-api-call';
import { podioAuth } from '../src/lib/auth';
import { podioProps } from '../src/lib/common/props';
import { podioUtils } from '../src/lib/common/utils';

const auth: AppConnectionValueForAuthProperty<typeof podioAuth> = {
  type: AppConnectionType.OAUTH2,
  access_token: 'TKN',
  data: {},
  props: {},
};

function stubFetch(respond: (request: { url: string }) => unknown): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const body = typeof init?.body === 'string' ? init.body : null;
      seen.push({ url, body });
      return new Response(JSON.stringify(respond({ url })), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    })
  );
  return seen;
}

async function createTask(
  overrides: Partial<CreateTaskProps> = {}
): Promise<Seen[]> {
  const seen = stubFetch(() => ({ task_id: 1, text: 'Call Pat' }));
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
  const seen = stubFetch(({ url }) =>
    url.includes('/user/status') ? { user: { user_id: 99 } } : []
  );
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

function sentBody(seen: Seen[]): unknown {
  return JSON.parse(seen[0].body ?? 'null');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('podioUtils step form helpers', () => {
  test.each(['', '  ', 'soon'])(
    'a reminder of %j is not sent',
    (remindDelta) => {
      expect(
        podioUtils.reminder({ value: { remind_delta: remindDelta } })
      ).toBeUndefined();
    }
  );

  test('a typed or zero reminder becomes a number', () => {
    expect(podioUtils.reminder({ value: { remind_delta: '30' } })).toEqual({
      remind_delta: 30,
    });
    expect(podioUtils.reminder({ value: { remind_delta: 0 } })).toEqual({
      remind_delta: 0,
    });
  });

  test('a yearly recurrence is sent without config, a weekly one is not', () => {
    expect(
      podioUtils.recurrence({ value: { name: 'yearly', step: '1' } })
    ).toEqual({ name: 'yearly', step: 1 });
    expect(
      podioUtils.recurrence({ value: { name: 'weekly', step: '1' } })
    ).toBeUndefined();
  });

  test('a blank recurrence config is left out', () => {
    expect(
      podioUtils.recurrence({ value: { name: 'yearly', config: '  ' } })
    ).toStrictEqual({ name: 'yearly' });
    expect(
      podioUtils.recurrence({ value: { name: 'monthly', config: '  ' } })
    ).toBeUndefined();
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
    stubFetch(() => ({
      fields: [
        {
          field_id: 5,
          type: 'location',
          config: { label: 'Address', description: 'Client name' },
        },
      ],
    }));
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
    const seen = stubFetch(() => ({ status_id: 1 }));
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

type Seen = { url: string; body: string | null };
