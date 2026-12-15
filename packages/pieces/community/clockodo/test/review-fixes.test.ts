import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { createMockActionContext, createMockPollingTriggerContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { ClockodoClient } from '../src/lib/common/client';
import { clockodoRequests } from '../src/lib/common/requests';
import { COLOR_OPTIONS, clockodoCommon, normalizeColor, pollNewById } from '../src/lib/common';
import { clockodoOutputSchemas } from '../src/lib/common/output-schemas';
import createCustomer from '../src/lib/actions/customer/create-customer';
import updateCustomer from '../src/lib/actions/customer/update-customer';
import listCustomers from '../src/lib/actions/customer/list-customers';
import createProject from '../src/lib/actions/project/create-project';
import listProjects from '../src/lib/actions/project/list-projects';
import updateProject from '../src/lib/actions/project/update-project';
import createService from '../src/lib/actions/service/create-service';
import createUser from '../src/lib/actions/user/create-user';
import updateUser from '../src/lib/actions/user/update-user';
import createAbsence from '../src/lib/actions/absence/create-absence';
import listEntries from '../src/lib/actions/entry/list-entries';
import { aiDeleteService, aiGetService, aiUpdateService } from '../src/lib/actions/ai/ai-service';
import newEntry from '../src/lib/triggers/new-entry';
import newAbsence from '../src/lib/triggers/new-absence-enquiry';

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return { ...actual, httpClient: { sendRequest: (...args: unknown[]) => sendRequest(...args) } };
});

const sendRequest = vi.fn();

const AUTH = {
  email: 'me@example.org',
  token: 'key-1',
  company_name: 'Acme',
  company_email: 'dev@acme.test',
};

const BASE = 'https://my.clockodo.com/api';

function ok(body: unknown) {
  return { status: 200, headers: {}, body };
}

function fetchLike(request: { headers: Record<string, string> }) {
  new Headers(request.headers);
  return ok({ data: { id: 1 } });
}

function client(clientName: string) {
  return new ClockodoClient({ email: AUTH.email, token: AUTH.token, clientName, clientEmail: AUTH.company_email });
}

function runAction({ action, propsValue }: { action: Runnable; propsValue: Record<string, unknown> }): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue });
  return Reflect.apply(action.run, action, [{ ...base, auth: { type: 'CUSTOM_AUTH', props: AUTH } }]);
}

function lastRequest() {
  const calls = sendRequest.mock.calls;
  return calls[calls.length - 1][0];
}

function memoryStore() {
  const data = new Map<string, unknown>();
  return {
    data,
    store: {
      put: async (key: string, value: unknown) => {
        data.set(key, value);
        return value;
      },
      get: async (key: string) => (data.has(key) ? data.get(key) : null),
      delete: async (key: string) => {
        data.delete(key);
      },
    },
  };
}

function triggerContext({ store, isRepublish }: { store: ReturnType<typeof memoryStore>['store']; isRepublish?: boolean }) {
  const base = createMockPollingTriggerContext<InputPropertyMap>({ propsValue: {} });
  return { ...base, store, isRepublish, auth: { type: 'CUSTOM_AUTH', props: AUTH } };
}

function call({ hook, context }: { hook: unknown; context: unknown }): Promise<unknown> {
  return Reflect.apply(Function.prototype.call, hook, [undefined, context]);
}

function schemaKeys(schemaName: string): string[] {
  const schema = clockodoOutputSchemas[schemaName];
  return schema.fields.flatMap((field) => [
    field.key,
    ...(field.children ?? []).map((child) => field.key + '.' + child.key),
    ...(field.listItems ?? []).map((item) => field.key + '[].' + item.key),
  ]);
}

afterEach(() => {
  sendRequest.mockReset();
  vi.useRealTimers();
});

describe('external application header', () => {
  it('a company name with a non-Latin-1 letter still sends the request', async () => {
    sendRequest.mockImplementation(fetchLike);
    await expect(client('Acme GmbH').getCurrentUser()).resolves.toEqual({ id: 1 });
    await expect(client('Łódź Software').getCurrentUser()).resolves.toEqual({ id: 1 });
    expect(sendRequest).toHaveBeenCalledTimes(2);
    expect(lastRequest().headers['X-Clockodo-External-Application']).toBe('%C5%81ód%C5%BA Software;dev@acme.test');
  });

  it('keeps Latin-1 letters and encodes emoji', async () => {
    sendRequest.mockImplementation(fetchLike);
    await client('Müller 🚀').getCurrentUser();
    expect(lastRequest().headers['X-Clockodo-External-Application']).toBe('Müller %F0%9F%9A%80;dev@acme.test');
  });

  it('a write with that name is not told it may have been applied', async () => {
    sendRequest.mockImplementation(fetchLike);
    await expect(client('Łódź Software').createCustomer({ name: 'x' })).resolves.toEqual({ id: 1 });
  });
});

describe('local errors are not network errors', () => {
  it('does not retry a local TypeError on GET and says nothing was sent', async () => {
    sendRequest.mockRejectedValue(new TypeError('Invalid URL'));
    const message = String(await client('Acme').getCurrentUser().catch((e: unknown) => e));
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(message).not.toContain('network error');
    expect(message).toContain('could not be sent');
  });

  it('does not warn that a write may have been applied for a local TypeError', async () => {
    sendRequest.mockRejectedValue(new TypeError('Cannot convert argument to a ByteString'));
    const message = String(await client('Acme').createCustomer({ name: 'x' }).catch((e: unknown) => e));
    expect(message).not.toContain('may still have been applied');
  });

  it('still retries a real fetch failure', async () => {
    vi.useFakeTimers();
    sendRequest
      .mockRejectedValueOnce(new TypeError('fetch failed', { cause: new Error('ECONNRESET') }))
      .mockResolvedValueOnce(ok({ data: { id: 1 } }));
    const promise = client('Acme').getCurrentUser();
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toEqual({ id: 1 });
    expect(sendRequest).toHaveBeenCalledTimes(2);
  });
});

describe('vendor error bodies', () => {
  it('reads the v3/v4 422 body errors[].error.message', async () => {
    sendRequest.mockRejectedValue(
      new HttpError({}, { status: 422, responseBody: { errors: [{ error: { type: 'x', message: 'The resource must be inactive.', path: 'active' } }] } })
    );
    await expect(client('Acme').deleteCustomer(1)).rejects.toThrow(
      'Clockodo delete customer failed (422): The resource must be inactive (active).'
    );
  });

  it('does not put an HTML gateway page into the message', async () => {
    sendRequest.mockRejectedValue(new HttpError({}, { status: 502, responseBody: '<html><head><title>502 Bad Gateway</title></head></html>' }));
    const message = String(await client('Acme').createCustomer({ name: 'x' }).catch((e: unknown) => e));
    expect(message).not.toContain('<html>');
  });

  it('does not repeat the 403 hint when Clockodo sends no message', async () => {
    sendRequest.mockRejectedValue(new HttpError({}, { status: 403, responseBody: {} }));
    await expect(client('Acme').createCustomer({ name: 'x' })).rejects.toThrow(
      /^Clockodo create customer failed \(403\): access denied; the Clockodo user lacks the permission or the feature is not part of the plan\.$/
    );
  });
});

describe('request parsers', () => {
  it('rejects an impossible date-time like parseIsoDate does', () => {
    expect(() => clockodoRequests.parseIsoDateTime({ value: '2026-02-30T09:00:00Z', field: 'Start Time' })).toThrow(/not a real calendar date/);
    expect(clockodoRequests.parseIsoDateTime({ value: '2026-02-28T11:00:00+02:00', field: 'Start Time' })).toBe('2026-02-28T09:00:00Z');
  });

  it('an update with both budget flags keeps the stored from_subprojects', () => {
    const stored = { amount: 100, monetary: true, hard: true, from_subprojects: true };
    const input = { amount: 50, is_hours: true, is_not_strict: false };
    const stored_budget = clockodoRequests.needsStoredBudget(input) ? stored : undefined;
    expect(clockodoRequests.projectUpdateBody({ budget_input: input, stored_budget }).budget?.from_subprojects).toBe(true);
  });

  it('an unticked hours flag means money, as the Budget help text says', () => {
    const stored = { amount: 10, monetary: false, hard: true, from_subprojects: false };
    const input = { amount: 5000, is_hours: false, is_not_strict: false };
    const body = clockodoRequests.projectUpdateBody({
      budget_input: input,
      stored_budget: clockodoRequests.needsStoredBudget(input) ? stored : undefined,
    });
    expect(body.budget?.monetary).toBe(true);
  });

  it('Keep follows the checkbox: ticked sets yes, unticked leaves the field unchanged', () => {
    expect(clockodoRequests.checkboxOrStatus({ checkbox: true, status: 'keep', field: 'Active Status' })).toBe(true);
    expect(clockodoRequests.checkboxOrStatus({ checkbox: false, status: 'keep', field: 'Active Status' })).toBeUndefined();
    expect(clockodoRequests.checkboxOrStatus({ checkbox: true, status: 'no', field: 'Active Status' })).toBe(false);
  });

  it('team status accepts keep/remove case-insensitively and rejects other values', () => {
    expect(clockodoRequests.parseTeamStatus('Remove')).toBe(true);
    expect(clockodoRequests.parseTeamStatus('Remove from team')).toBe(true);
    expect(clockodoRequests.parseTeamStatus('keep')).toBe(false);
    expect(clockodoRequests.parseTeamStatus(undefined)).toBe(false);
    expect(() => clockodoRequests.parseTeamStatus('drop')).toThrow(/Team Status must be keep or remove/);
  });
});

describe('polling', () => {
  it('a new item listed twice starts one run', async () => {
    const { store } = memoryStore();
    await pollNewById({ store, storeKey: 'k', items: [{ id: 10 }] });
    const out = await pollNewById({ store, storeKey: 'k', items: [{ id: 10 }, { id: 11 }, { id: 11 }] });
    expect(out.map((i) => i.id)).toEqual([11]);
  });

  it.each([
    ['new entry', newEntry, 'clockodo_new_entry_last_id', { entries: [{ id: 50 }], paging: { count_pages: 1 } }],
    ['new absence', newAbsence, 'clockodo_new_absence_last_id', { data: [{ id: 50 }] }],
  ])('%s keeps its checkpoint on a republish, so items created meanwhile still fire', async (_label, trigger, key, body) => {
    const { store, data } = memoryStore();
    data.set(key, 40);
    sendRequest.mockResolvedValue(ok(body));
    await call({ hook: trigger.onEnable, context: triggerContext({ store, isRepublish: true }) });
    expect(data.get(key)).toBe(40);
    expect(sendRequest).not.toHaveBeenCalled();
    await call({ hook: trigger.onDisable, context: triggerContext({ store }) });
    expect(data.get(key)).toBe(40);
    const fired = await call({ hook: trigger.run, context: triggerContext({ store }) });
    expect(fired).toEqual([expect.objectContaining({ id: 50 })]);
  });

  it.each([
    ['new entry', newEntry, 'clockodo_new_entry_last_id', { entries: [{ id: 50 }], paging: { count_pages: 1 } }],
    ['new absence', newAbsence, 'clockodo_new_absence_last_id', { data: [{ id: 50 }] }],
  ])('%s re-baselines on a real enable and on a republish without a checkpoint', async (_label, trigger, key, body) => {
    const { store, data } = memoryStore();
    data.set(key, 40);
    sendRequest.mockResolvedValue(ok(body));
    await call({ hook: trigger.onEnable, context: triggerContext({ store }) });
    expect(data.get(key)).toBe(50);
    data.delete(key);
    await call({ hook: trigger.onEnable, context: triggerContext({ store, isRepublish: true }) });
    expect(data.get(key)).toBe(50);
  });

  it.each([
    ['new entry', newEntry, 'clockodo_new_entry_last_id', { entries: [{ id: 41 }, { id: 50 }], paging: { count_pages: 1 } }],
  ])('%s takes over the checkpoint of the previous version on upgrade, so items waiting at the upgrade still fire', async (_label, trigger, key, body) => {
    const { store, data } = memoryStore();
    data.set('lastItem', 40);
    sendRequest.mockResolvedValue(ok(body));
    await call({ hook: trigger.onEnable, context: triggerContext({ store, isRepublish: true }) });
    expect(data.get(key)).toBe(40);
    expect(data.has('lastItem')).toBe(false);
    expect(data.has('clockodo_new_entry_skip_ids')).toBe(false);
    const fired = await call({ hook: trigger.run, context: triggerContext({ store }) });
    expect(fired).toEqual([expect.objectContaining({ id: 41 }), expect.objectContaining({ id: 50 })]);
  });

  it.each([
    ['a changed input', false],
    ['an off/on toggle', undefined],
  ])('new entry drops the previous version checkpoint and re-baselines on %s', async (_label, isRepublish) => {
    const { store, data } = memoryStore();
    data.set('lastItem', 40);
    sendRequest.mockResolvedValue(ok({ entries: [{ id: 41 }, { id: 50 }], paging: { count_pages: 1 } }));
    await call({ hook: newEntry.onEnable, context: triggerContext({ store, isRepublish }) });
    expect(data.get('clockodo_new_entry_last_id')).toBe(50);
    expect(data.has('lastItem')).toBe(false);
  });

  it.each([true, 7])('Team Status rejects a mapped %s with a clear message', async (value) => {
    expect(() => clockodoRequests.parseTeamStatus(value)).toThrow('Team Status must be keep or remove');
  });

  it.each([
    ['Yes', true],
    [true, true],
    [' NO ', false],
    [false, false],
    ['true', true],
    ['False', false],
  ])('a mapped status %s is read as %s', async (status, expected) => {
    expect(clockodoRequests.checkboxOrStatus({ checkbox: undefined, status, field: 'Active Status' })).toBe(expected);
  });

  it('new entry on upgrade fires entries created around the upgrade, not older ones the previous version never saw', async () => {
    const OLD = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const NEW = new Date(Date.now() - 5 * 60 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const { store, data } = memoryStore();
    data.set('lastItem', 40);
    sendRequest.mockImplementation(async (request: { queryParams: Record<string, string> }) => {
      if (request.queryParams.items_per_page === '1000') {
        return ok({ entries: [{ id: 30, time_insert: OLD }, { id: 41, time_insert: OLD }, { id: 45, time_insert: OLD }, { id: 46, time_insert: NEW }, { id: 50, time_insert: NEW }], paging: { count_pages: 1 } });
      }
      if (request.queryParams.page === '2') {
        return ok({ entries: [{ id: 40 }, { id: 50 }], paging: { count_pages: 2 } });
      }
      return ok({ entries: [{ id: 30 }, { id: 41 }, { id: 45 }], paging: { count_pages: 2 } });
    });
    await call({ hook: newEntry.onEnable, context: triggerContext({ store, isRepublish: true }) });
    expect(data.get('clockodo_new_entry_last_id')).toBe(40);
    expect(data.get('clockodo_new_entry_skip_ids')).toEqual([41, 45]);
    const fired = await call({ hook: newEntry.run, context: triggerContext({ store }) });
    expect(fired).toEqual([expect.objectContaining({ id: 46 }), expect.objectContaining({ id: 50 })]);
    expect(data.has('clockodo_new_entry_skip_ids')).toBe(false);
    sendRequest.mockResolvedValue(ok({ entries: [{ id: 50 }, { id: 51 }], paging: { count_pages: 1 } }));
    const next = await call({ hook: newEntry.run, context: triggerContext({ store }) });
    expect(next).toEqual([expect.objectContaining({ id: 51 })]);
  });

  it('new entry re-reads the list when a record is removed between page reads, so the record that moved up is not skipped', async () => {
    const { store, data } = memoryStore();
    data.set('clockodo_new_entry_last_id', 10);
    let firstRead = true;
    sendRequest.mockImplementation(async (request: { queryParams: Record<string, string> }) => {
      const page = request.queryParams.page;
      if (firstRead) {
        if (page === '1') {
          return ok({ entries: [{ id: 11 }, { id: 12 }], paging: { count_pages: 2, count_items: 4 } });
        }
        firstRead = false;
        return ok({ entries: [{ id: 14 }], paging: { count_pages: 2, count_items: 3 } });
      }
      if (page === '1') {
        return ok({ entries: [{ id: 11 }, { id: 13 }], paging: { count_pages: 2, count_items: 3 } });
      }
      return ok({ entries: [{ id: 14 }], paging: { count_pages: 2, count_items: 3 } });
    });
    const fired = await call({ hook: newEntry.run, context: triggerContext({ store }) });
    expect(fired.map((item: { id: number }) => item.id)).toEqual([11, 13, 14]);
    expect(data.get('clockodo_new_entry_last_id')).toBe(14);
  });

  it('new entry fails the poll and keeps the checkpoint when the list keeps shrinking while it is read', async () => {
    const { store, data } = memoryStore();
    data.set('clockodo_new_entry_last_id', 10);
    let count = 100;
    sendRequest.mockImplementation(async (request: { queryParams: Record<string, string> }) => {
      count -= 1;
      return ok({ entries: [{ id: request.queryParams.page === '1' ? 11 : 12 }], paging: { count_pages: 2, count_items: count } });
    });
    await expect(call({ hook: newEntry.run, context: triggerContext({ store }) })).rejects.toThrow('removed from the list while it was being read');
    expect(data.get('clockodo_new_entry_last_id')).toBe(10);
  });

  it('new absence on upgrade takes over the old checkpoint, fires absences enquired since yesterday and skips older ones once', async () => {
    const { store, data } = memoryStore();
    data.set('lastItem', 40);
    const today = new Date().toISOString().slice(0, 10);
    const old = '2026-01-05';
    sendRequest.mockResolvedValue(ok({ data: [{ id: 41, date_enquired: old }, { id: 50, date_enquired: today }] }));
    await call({ hook: newAbsence.onEnable, context: triggerContext({ store, isRepublish: true }) });
    expect(data.get('clockodo_new_absence_last_id')).toBe(40);
    expect(data.has('lastItem')).toBe(false);
    expect(data.get('clockodo_new_absence_skip_ids')).toEqual([41]);
    const fired = await call({ hook: newAbsence.run, context: triggerContext({ store }) });
    expect(idsOf(fired)).toEqual([50]);
    expect(data.has('clockodo_new_absence_skip_ids')).toBe(false);
    sendRequest.mockResolvedValue(ok({ data: [{ id: 41, date_enquired: old }, { id: 50, date_enquired: today }, { id: 51, date_enquired: old }] }));
    const next = await call({ hook: newAbsence.run, context: triggerContext({ store }) });
    expect(idsOf(next)).toEqual([51]);
  });

  it('new absence enabled for the first time starts from the newest absence', async () => {
    const { store, data } = memoryStore();
    sendRequest.mockResolvedValue(ok({ data: [{ id: 41 }, { id: 50 }] }));
    await call({ hook: newAbsence.onEnable, context: triggerContext({ store }) });
    expect(data.get('clockodo_new_absence_last_id')).toBe(50);
    expect(data.has('clockodo_new_absence_skip_ids')).toBe(false);
  });

  it('new entry reads 1000 entries per page and explains a window that is too large', async () => {
    const { store } = memoryStore();
    sendRequest.mockResolvedValue(ok({ entries: [{ id: 1 }], paging: { count_pages: 500 } }));
    const error = await call({ hook: newEntry.run, context: triggerContext({ store }) }).catch((e: unknown) => e);
    expect(sendRequest.mock.calls[0][0].queryParams.items_per_page).toBe('1000');
    expect(sendRequest).toHaveBeenCalledTimes(100);
    expect(String(error)).toMatch(/stopped after 100 pages\. New Entry reads every entry dated in the last 90 days/);
  });
});

describe('create defaults', () => {
  it.each([
    ['customer', createCustomer, { name: 'A' }],
    ['project', createProject, { name: 'P', customer_id: 1 }],
    ['service', createService, { name: 'S' }],
  ])('create %s has Active ticked by default', (_label, action) => {
    expect(action.props.active.defaultValue).toBe(true);
  });

  it.each([
    ['customer', createCustomer, { name: 'A', active: false, billable: false }, { name: 'A', active: false }],
    ['customer', createCustomer, { name: 'A', active: true, billable: true }, { name: 'A', active: true, billable_default: true }],
    ['project', createProject, { name: 'P', customer_id: 1, active: true, billable: false }, { name: 'P', customers_id: 1, active: true }],
    ['service', createService, { name: 'S', active: true }, { name: 'S', active: true }],
  ])('create %s sends active as given and billable only when ticked', async (_label, action, props, body) => {
    sendRequest.mockResolvedValue(ok({ data: { id: 1 } }));
    await runAction({ action, propsValue: props });
    expect(lastRequest().body).toEqual(body);
  });

  it('create user sends permissions only when ticked', async () => {
    sendRequest.mockResolvedValue(ok({ data: { id: 1 } }));
    await runAction({
      action: createUser,
      propsValue: {
        name: 'J',
        email: 'j@x.test',
        role: 'worker',
        can_generally_see_absences: false,
        can_generally_manage_absences: false,
        can_add_customers: true,
      },
    });
    expect(lastRequest().body).toEqual({ name: 'J', email: 'j@x.test', role: 'worker', can_add_customers: true });
  });

  it('create absence leaves half_day to Clockodo when unticked', async () => {
    sendRequest.mockResolvedValue(ok({ data: { id: 1 } }));
    await runAction({
      action: createAbsence,
      propsValue: { date_since: '2026-03-02T00:00:00.000Z', date_until: '2026-03-02T00:00:00.000Z', type: 1, half_days: false, approved: false, sick_note: false },
    });
    expect(lastRequest().body).not.toHaveProperty('half_day');
  });
});

describe('project budget', () => {
  it('keeps the stored interval and notification thresholds when only the amount changes', async () => {
    sendRequest
      .mockResolvedValueOnce(ok({ data: { id: 7, budget: { amount: 10, monetary: true, hard: true, from_subprojects: false, interval: 'monthly', notification_thresholds: [80, 100] } } }))
      .mockResolvedValueOnce(ok({ data: { id: 7 } }));
    await runAction({ action: updateProject, propsValue: { project_id: 7, budget: 50 } });
    expect(lastRequest().body).toEqual({
      budget: { amount: 50, monetary: true, hard: true, from_subprojects: false, interval: 'monthly', notification_thresholds: [80, 100] },
    });
  });
});

describe('list filters', () => {
  it.each([
    ['customers', listCustomers, '/v3/customers', { customers: [] }],
    ['projects', listProjects, '/v4/projects', { data: [] }],
  ])('an unticked Active Filter lists active and inactive %s', async (_label, action, path, body) => {
    sendRequest.mockResolvedValue(ok(body));
    await runAction({ action, propsValue: { active_filter: false } });
    expect(lastRequest().url).toBe(BASE + path);
    expect(lastRequest().queryParams).not.toHaveProperty('filter[active]');
    await runAction({ action, propsValue: { active_filter: true } });
    expect(lastRequest().queryParams['filter[active]']).toBe('true');
    await runAction({ action, propsValue: { active_filter: false, active_filter_status: 'no' } });
    expect(lastRequest().queryParams['filter[active]']).toBe('false');
  });

  it('list entries does not send enhanced_list when unticked', async () => {
    sendRequest.mockResolvedValue(ok({ entries: [], paging: { count_pages: 1 } }));
    await runAction({
      action: listEntries,
      propsValue: { time_since: '2026-01-01T00:00:00Z', time_until: '2026-02-01T00:00:00Z', enhanced_list: false },
    });
    expect(lastRequest().queryParams).not.toHaveProperty('enhanced_list');
  });
});

describe('color', () => {
  it('keeps the saved hex values as dropdown options', () => {
    const options = clockodoCommon.color(false).options.options.map((o) => o.value);
    expect(options).toEqual(COLOR_OPTIONS.map((o) => o.hex));
    expect(options).toContain(15634787);
  });

  it.each([
    [15634787, 1],
    ['15634787', 1],
    [6, 6],
    ['6', 6],
    [' 9 ', 9],
    [undefined, undefined],
    ['', undefined],
  ])('normalizeColor(%j) = %s', (value, expected) => {
    expect(normalizeColor(value)).toBe(expected);
  });

  it.each([[123], ['blue'], [10]])('normalizeColor(%j) is rejected with a clear message', (value) => {
    expect(() => normalizeColor(value)).toThrow(/Color must be one of the listed colors/);
  });

  it('update customer maps a color given as mapped text', async () => {
    sendRequest.mockResolvedValue(ok({ data: { id: 1 } }));
    await runAction({ action: updateCustomer, propsValue: { customer_id: 3, color: '15634787' } });
    expect(lastRequest().body).toEqual({ color: 1 });
  });
});

describe('update user team status', () => {
  it('a mapped "Remove" removes the user from the team', async () => {
    sendRequest.mockResolvedValue(ok({ data: { id: 3, teams_id: null } }));
    await runAction({ action: updateUser, propsValue: { user_id: 3, team_status: 'Remove' } });
    expect(lastRequest().body).toEqual({ teams_id: null });
  });

  it('an off-list team status fails instead of being ignored', async () => {
    await expect(runAction({ action: updateUser, propsValue: { user_id: 3, team_status: 'drop' } })).rejects.toThrow(/Team Status/);
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

describe('ai service actions', () => {
  it('get service reads v4 by numeric text id', async () => {
    sendRequest.mockResolvedValue(ok({ data: { id: 9, name: 'Consulting' } }));
    await expect(runAction({ action: aiGetService, propsValue: { service_id: ' 9 ' } })).resolves.toEqual({ id: 9, name: 'Consulting' });
    expect(lastRequest()).toMatchObject({ method: HttpMethod.GET, url: BASE + '/v4/services/9' });
  });

  it.each([
    [{ active: 'no' }, { active: false }],
    [{ active: 'yes', name: 'New' }, { name: 'New', active: true }],
    [{ number: '', note: 'n' }, { number: null, note: 'n' }],
  ])('update service %j sends %j', async (props, body) => {
    sendRequest.mockResolvedValue(ok({ data: { id: 9 } }));
    await runAction({ action: aiUpdateService, propsValue: { service_id: '9', ...props } });
    expect(lastRequest()).toMatchObject({ method: HttpMethod.PUT, url: BASE + '/v4/services/9' });
    expect(lastRequest().body).toEqual(body);
  });

  it('update service rejects an unknown active value', async () => {
    await expect(runAction({ action: aiUpdateService, propsValue: { service_id: '9', active: 'maybe' } })).rejects.toThrow(/Active must be "yes" or "no"/);
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('delete service returns success and the id', async () => {
    sendRequest.mockResolvedValue(ok({ success: true }));
    await expect(runAction({ action: aiDeleteService, propsValue: { service_id: '9' } })).resolves.toEqual({ success: true, id: 9 });
    expect(lastRequest()).toMatchObject({ method: HttpMethod.DELETE, url: BASE + '/v4/services/9' });
  });

  it('rejects a non-numeric service id before calling Clockodo', async () => {
    await expect(runAction({ action: aiGetService, propsValue: { service_id: 'abc' } })).rejects.toThrow(/Service ID must be a positive whole number/);
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

describe('output schemas', () => {
  it.each([
    ['customer', ['bill_service_id', 'service_assignments', 'test_data']],
    ['project', ['automatic_completion', 'bill_service_id', 'billed_money', 'budget.interval', 'budget.notification_thresholds', 'service_assignments', 'test_data']],
    ['service', ['bill_service_id']],
    ['user', ['absence_managers_id', 'access_groups_ids', 'boss', 'support_pin', 'weekstart_monday', 'worktime_regulation_id', 'work_time_regulations_id']],
    ['entry', ['lumpsum', 'revenue', 'test_data', 'hourly_rate', 'time_clocked_since']],
    ['entries', ['entries[].lumpsum', 'entries[].revenue', 'entries[].customers_name', 'entries[].subprojects_name', 'entries[].test_data']],
    ['subprojects', ['subprojects[].automatic_completion', 'subprojects[].budget', 'subprojects[].start_date', 'subprojects[].service_assignments']],
    ['runningClock', ['running.lumpsum', 'running.test_data']],
  ])('%s declares the keys Clockodo returns', (name, keys) => {
    expect(schemaKeys(name)).toEqual(expect.arrayContaining(keys));
  });

  it.each(['entry', 'runningClock'])('%s does not offer the enhanced-list name fields', (name) => {
    expect(schemaKeys(name).filter((k) => k.endsWith('_name'))).toEqual([]);
  });
});

type Runnable = { run: (...args: unknown[]) => unknown };

function idsOf(items: unknown): unknown[] {
  return Array.isArray(items) ? items.map((item: unknown) => (typeof item === 'object' && item !== null ? Reflect.get(item, 'id') : undefined)) : [];
}
