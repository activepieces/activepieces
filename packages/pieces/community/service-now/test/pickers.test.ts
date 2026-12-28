import { httpClient } from '@activepieces/pieces-common';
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

  it('loads catalog items', async () => {
    respondWith([{ sys_id: 'item', name: 'Laptop' }]);

    const state = await loadOptions({ dropdown: catalogItemDropdown, propsValue: { auth } });

    expect(state.disabled).toBe(false);
    expect(state.options).toEqual([{ label: 'Laptop', value: 'item' }]);
  });
});
