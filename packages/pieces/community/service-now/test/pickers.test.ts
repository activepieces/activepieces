import { HttpError, httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogItemDropdown, recordDropdown, tableDropdown } from '../src/lib/common/props';

const auth = {
  type: 'CUSTOM_AUTH',
  props: {
    instanceUrl: 'https://dev12345.service-now.com',
    username: 'admin',
    password: 'secret',
  },
};

const sendRequest = vi.spyOn(httpClient, 'sendRequest');

function respondWith(result: unknown) {
  sendRequest.mockResolvedValue({ status: 200, headers: {}, body: { result } });
}

function failWith({ status, body }: { status: number; body?: unknown }) {
  sendRequest.mockRejectedValue(new HttpError(undefined, { status, responseBody: body }));
}

function loadOptions({ dropdown, propsValue }: { dropdown: { options: unknown }; propsValue: Record<string, unknown> }) {
  const context = {
    server: { apiUrl: '', publicUrl: '', token: '' },
    project: { id: 'project', externalId: async () => undefined },
  };
  const options = dropdown.options;
  if (typeof options !== 'function') {
    throw new Error('The dropdown has no options loader.');
  }
  return Reflect.apply(options, dropdown, [propsValue, context]);
}

describe('ServiceNow pickers with a custom auth connection', () => {
  afterEach(() => {
    sendRequest.mockReset();
  });

  it('loads tables', async () => {
    respondWith([{ name: 'u_custom', label: 'Custom' }]);

    const state = await loadOptions({ dropdown: tableDropdown, propsValue: { auth } });

    expect(state.disabled).toBe(false);
    expect(state.options).toContainEqual({ label: 'Custom (u_custom)', value: 'u_custom' });
    expect(sendRequest.mock.calls[0][0].url).toBe('https://dev12345.service-now.com/api/now/table/sys_db_object');
  });

  it('loads records of the picked table', async () => {
    respondWith([{ sys_id: 'abc', number: 'INC0000001', short_description: 'Printer' }]);

    const state = await loadOptions({ dropdown: recordDropdown, propsValue: { auth, table: 'incident' } });

    expect(state.disabled).toBe(false);
    expect(state.options).toEqual([{ label: 'INC0000001 – Printer', value: 'abc' }]);
    expect(sendRequest.mock.calls[0][0].queryParams).toMatchObject({
      sysparm_display_value: 'true',
      sysparm_exclude_reference_link: 'true',
    });
  });

  it('tells records with the same name apart by Sys ID when they have no number', async () => {
    respondWith([
      { sys_id: 'user1', name: 'Alex Smith' },
      { sys_id: 'user2', name: 'Alex Smith' },
      { sys_id: 'user3' },
    ]);

    const state = await loadOptions({ dropdown: recordDropdown, propsValue: { auth, table: 'sys_user' } });

    expect(state.options).toEqual([
      { label: 'Alex Smith (user1)', value: 'user1' },
      { label: 'Alex Smith (user2)', value: 'user2' },
      { label: 'user3', value: 'user3' },
    ]);
  });

  it('keeps the common tables when the user may not read the table list', async () => {
    failWith({ status: 403 });

    const state = await loadOptions({ dropdown: tableDropdown, propsValue: { auth } });

    expect(state.disabled).toBe(false);
    expect(state.options).toContainEqual({ label: 'Incident (incident)', value: 'incident' });
  });

  it.each([
    { status: 401, text: 'Sign-in failed. Check connection.' },
    { status: 503, text: 'ServiceNow error 503. Try again later.' },
  ])('shows the reason instead of a short table list on $status', async ({ status, text }) => {
    failWith({ status });

    const state = await loadOptions({ dropdown: tableDropdown, propsValue: { auth } });

    expect(state).toEqual({ disabled: true, placeholder: text, options: [] });
  });

  it('reports a table list that cannot be reached', async () => {
    sendRequest.mockRejectedValue(new TypeError('fetch failed'));

    const state = await loadOptions({ dropdown: tableDropdown, propsValue: { auth } });

    expect(state).toEqual({
      disabled: true,
      placeholder: 'No answer from ServiceNow. Check the instance URL.',
      options: [],
    });
  });

  it.each([
    { status: 403, body: undefined, text: 'This user has no access to this list.' },
    { status: 400, body: { error: { message: 'Invalid table u_gone' } }, text: 'ServiceNow: Invalid table u_gone' },
    { status: 404, body: undefined, text: 'ServiceNow error 404.' },
  ])('says why records did not load on $status', async ({ status, body, text }) => {
    failWith({ status, body });

    const state = await loadOptions({ dropdown: recordDropdown, propsValue: { auth, table: 'u_gone' } });

    expect(state.placeholder).toBe(text);
  });

  it('loads catalog items', async () => {
    respondWith([{ sys_id: 'item', name: 'Laptop' }]);

    const state = await loadOptions({ dropdown: catalogItemDropdown, propsValue: { auth } });

    expect(state.disabled).toBe(false);
    expect(state.options).toEqual([{ label: 'Laptop', value: 'item' }]);
  });
});
