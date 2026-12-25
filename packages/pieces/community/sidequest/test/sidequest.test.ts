import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockActionContext, createMockPollingTriggerContext } from '../../../framework/src/lib/test';
import { sideQuestAuth, sidequest } from '../src';
import { approveQuest } from '../src/lib/actions/approve-quest';
import { getQuest } from '../src/lib/actions/get-quest';
import { makeQuickCall } from '../src/lib/actions/make-quick-call';
import { questUpdated } from '../src/lib/triggers/quest-updated';

function respond(body: unknown) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}

function callContext({ props = {}, runId = 'run_1', stepName = 'step_1' }: { props?: Partial<CallProps>; runId?: string; stepName?: string } = {}) {
  const base = createMockActionContext<typeof makeQuickCall.props>({ propsValue: { ...CALL_PROPS, ...props } });
  return { ...base, auth: AUTH, run: { ...base.run, id: runId }, step: { name: stepName } };
}

function triggerContext({ statuses, stored = {} }: { statuses: string[]; stored?: Record<string, unknown> }) {
  const data = new Map<string, unknown>(Object.entries(stored));
  const base = createMockPollingTriggerContext<typeof questUpdated.props>({ propsValue: { statuses } });
  const store = {
    put: async <T>(key: string, value: T) => {
      data.set(key, value);
      return value;
    },
    get: async (key: string) => data.get(key) ?? null,
    delete: async (key: string) => {
      data.delete(key);
    },
  };
  return { context: { ...base, auth: AUTH, store }, data };
}

async function idempotencyKeyFor(params: Parameters<typeof callContext>[0]): Promise<unknown> {
  const spy = respond({ id: 'q_1' });
  await makeQuickCall.run(callContext(params));
  const key = spy.mock.calls[0][0].body?.['idempotency_key'];
  spy.mockRestore();
  return key;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('piece', () => {
  it('exposes the call actions, custom API call and trigger', () => {
    expect(Object.keys(sidequest.actions())).toEqual(['make_quick_call', 'get_quest', 'approve_quest', 'custom_api_call']);
    expect(Object.keys(sidequest.triggers())).toEqual(['quest_updated']);
  });
});

describe('auth', () => {
  const server = { apiUrl: 'http://localhost:3000', publicUrl: 'http://localhost:4200', token: 'test-token', mintOidcToken: async () => 'test-oidc-token' };

  it('accepts a key the balance endpoint accepts', async () => {
    const spy = respond({ balance_usd: 5 });
    await expect(sideQuestAuth.validate?.({ auth: API_KEY, server })).resolves.toEqual({ valid: true });
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ method: HttpMethod.GET, url: 'https://sidequestpays.com/v1/balance', headers: AUTH_HEADERS }));
  });

  it('rejects a key the balance endpoint refuses', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('401'));
    await expect(sideQuestAuth.validate?.({ auth: 'bad', server })).resolves.toEqual({ valid: false, error: 'Invalid API key.' });
  });
});

describe('make_quick_call', () => {
  it('posts one balance-funded phone call', async () => {
    const spy = respond({ id: 'q_1', status: 'open' });
    await expect(makeQuickCall.run(callContext())).resolves.toEqual({ id: 'q_1', status: 'open' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.POST,
      url: 'https://sidequestpays.com/v1/quests',
      headers: AUTH_HEADERS,
      body: {
        template: 'phone_call',
        proof_template: 'phone_call',
        title: 'Call Joe’s Hardware',
        reward_usd: 0.8,
        funding: 'balance',
        confirm_accurate: true,
        brief: { what: 'Call Joe’s Hardware and find out:\nAre you open on Sunday?', which: 'Joe’s Hardware' },
      },
    });
    expect(spy.mock.calls[0][0].body?.['details']).toEqual({ call: { number: '+12155550100', if_no_answer: 'retry_then_voicemail', record: true } });
  });

  it('includes the caller identity and callback number when given', async () => {
    const spy = respond({ id: 'q_1' });
    await makeQuickCall.run(callContext({ props: { on_behalf_of: 'Acme', callback_number: '+12155550199', record: false } }));
    expect(spy.mock.calls[0][0].body).toMatchObject({
      brief: { what: expect.stringContaining('If asked, you are calling on behalf of Acme.') },
      details: { call: { callback_number: '+12155550199', record: false } },
    });
  });

  it('never posts or charges until the details are confirmed', async () => {
    const spy = respond({ id: 'q_1' });
    await expect(makeQuickCall.run(callContext({ props: { confirm_accurate: false } }))).rejects.toThrow('The Number and Questions Are Correct');
    expect(spy).not.toHaveBeenCalled();
  });

  it('limits the title to 140 characters', async () => {
    const spy = respond({ id: 'q_1' });
    await makeQuickCall.run(callContext({ props: { business_name: 'x'.repeat(300) } }));
    expect(spy.mock.calls[0][0].body?.['title']).toHaveLength(140);
  });

  it('reuses the idempotency key when the same step is retried', async () => {
    const first = await idempotencyKeyFor({});
    expect(first).toMatch(/^ap-run_1-step_1-[a-z0-9]+$/);
    expect(await idempotencyKeyFor({})).toBe(first);
  });

  it('uses a new idempotency key for another run, step, number or question', async () => {
    const keys = [
      await idempotencyKeyFor({}),
      await idempotencyKeyFor({ runId: 'run_2' }),
      await idempotencyKeyFor({ stepName: 'step_2' }),
      await idempotencyKeyFor({ props: { phone_number: '+12155550101' } }),
      await idempotencyKeyFor({ props: { question: 'Do you sell paint?' } }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('get_quest', () => {
  it('reads one quest and escapes the id', async () => {
    const spy = respond({ id: 'q_1', status: 'submitted' });
    const base = createMockActionContext<typeof getQuest.props>({ propsValue: { quest_id: 'q_1/../x' } });
    await expect(getQuest.run({ ...base, auth: AUTH })).resolves.toEqual({ id: 'q_1', status: 'submitted' });
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ method: HttpMethod.GET, url: 'https://sidequestpays.com/v1/quests/q_1%2F..%2Fx', headers: AUTH_HEADERS }));
  });
});

describe('approve_quest', () => {
  it.each([
    { rating: 5, body: { rating: 5 } },
    { rating: undefined, body: {} },
  ])('approves with rating $rating', async ({ rating, body }) => {
    const spy = respond({ status: 'approved' });
    const base = createMockActionContext<typeof approveQuest.props>({ propsValue: { quest_id: 'q_1', rating } });
    await approveQuest.run({ ...base, auth: AUTH });
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ method: HttpMethod.POST, url: 'https://sidequestpays.com/v1/quests/q_1/approve', body }));
  });
});

describe('quest_updated', () => {
  it('records current statuses on enable and clears them on disable', async () => {
    respond([{ id: 'q_1', status: 'claimed' }]);
    const { context, data } = triggerContext({ statuses: ['submitted'] });
    await questUpdated.onEnable(context);
    expect(data.get('statuses')).toEqual({ q_1: 'claimed' });
    await questUpdated.onDisable(context);
    expect(data.has('statuses')).toBe(false);
  });

  it('fires once when a quest reaches a selected status', async () => {
    const quest = { id: 'q_1', status: 'submitted' };
    respond([quest]);
    const { context } = triggerContext({ statuses: ['submitted'], stored: { statuses: { q_1: 'claimed' } } });
    await expect(questUpdated.run(context)).resolves.toEqual([{ event: 'submitted', previous_status: 'claimed', quest }]);
    await expect(questUpdated.run(context)).resolves.toEqual([]);
  });

  it('ignores statuses that were not selected', async () => {
    respond([{ id: 'q_1', status: 'cancelled' }]);
    const { context, data } = triggerContext({ statuses: ['submitted'], stored: { statuses: { q_1: 'claimed' } } });
    await expect(questUpdated.run(context)).resolves.toEqual([]);
    expect(data.get('statuses')).toEqual({ q_1: 'cancelled' });
  });

  it('delivers new results oldest first', async () => {
    respond([{ id: 'q_2', status: 'submitted' }, { id: 'q_1', status: 'submitted' }]);
    const { context } = triggerContext({ statuses: ['submitted'] });
    await expect(questUpdated.run(context)).resolves.toMatchObject([{ quest: { id: 'q_1' } }, { quest: { id: 'q_2' } }]);
  });

  it('returns at most five matching samples when tested', async () => {
    respond([{ id: 'q_0', status: 'cancelled' }, ...Array.from({ length: 8 }, (_, i) => ({ id: `q_${i + 1}`, status: 'submitted' }))]);
    const { context } = triggerContext({ statuses: ['submitted'] });
    const samples = await questUpdated.test(context);
    expect(samples).toHaveLength(5);
    expect(samples[0]).toMatchObject({ event: 'submitted', quest: { id: 'q_1' } });
  });
});

const API_KEY = 'sq_test_key';
const AUTH = { type: AppConnectionType.SECRET_TEXT as const, secret_text: API_KEY };
const AUTH_HEADERS = { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' };
const CALL_PROPS: CallProps = {
  phone_number: '+12155550100',
  business_name: 'Joe’s Hardware',
  question: 'Are you open on Sunday?',
  on_behalf_of: undefined,
  if_no_answer: 'retry_then_voicemail',
  callback_number: undefined,
  record: true,
  confirm_accurate: true,
};

type CallProps = {
  phone_number: string;
  business_name: string;
  question: string;
  on_behalf_of: string | undefined;
  if_no_answer: string;
  callback_number: string | undefined;
  record: boolean | undefined;
  confirm_accurate: boolean;
};
