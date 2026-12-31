import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { housecallPro } from '../src';
import { housecallProAuth } from '../src/lib/common';

const BASE = 'https://api.housecallpro.com';
const KEY = 'test-key';

const auth: AppConnectionValueForAuthProperty<typeof housecallProAuth> = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: KEY,
};

afterEach(() => {
  vi.restoreAllMocks();
});

async function run({ action, propsValue }: { action: string; propsValue: Record<string, unknown> }) {
  const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { ok: true } });
  const output: unknown = await housecallPro.actions()[action].run({ ...createMockActionContext({ propsValue }), auth });
  const requests: HttpRequest[] = spy.mock.calls.map(([request]) => request);
  return { output, requests };
}

describe('Update Customer', () => {
  const untouched = {
    auth,
    info: undefined,
    customer_id: 'cus_1',
    first_name: 'Jane',
    last_name: '',
    email: '',
    tags: [],
    addresses: [],
    clear_tags: false,
    notifications_enabled: true,
  };

  it('sends only filled fields and never the connection', async () => {
    const { requests } = await run({ action: 'update_customer', propsValue: untouched });
    expect(requests[0]).toMatchObject({ method: HttpMethod.PUT, url: `${BASE}/customers/cus_1` });
    expect(requests[0].body).toEqual({ first_name: 'Jane', notifications_enabled: true });
    expect(JSON.stringify(requests[0].body)).not.toContain(KEY);
  });

  it('removes all tags only when asked and Tags is empty', async () => {
    const cleared = await run({ action: 'update_customer', propsValue: { ...untouched, clear_tags: true } });
    expect(cleared.requests[0].body).toMatchObject({ tags: [] });
    vi.restoreAllMocks();
    const replaced = await run({ action: 'update_customer', propsValue: { ...untouched, clear_tags: true, tags: ['vip'] } });
    expect(replaced.requests[0].body).toMatchObject({ tags: ['vip'] });
  });
});

describe('line item kinds', () => {
  it.each([
    ['material', 'materials'],
    ['labor', 'labor'],
    ['fixed_discount', 'fixed discount'],
    ['percent_discount', 'percent discount'],
    ['fixed gratuity', 'fixed gratuity'],
    ['flat_quantity', 'flat_quantity'],
  ])('sends %s as %s', async (kind, expected) => {
    const added = await run({ action: 'add_job_line_item', propsValue: { job_id: 'job_1', name: 'Pipe', kind } });
    expect(added.requests[0].body).toEqual({ name: 'Pipe', kind: expected });
    vi.restoreAllMocks();
    const updated = await run({ action: 'update_job_line_item', propsValue: { job_id: 'job_1', id: 'li_1', kind } });
    expect(updated.requests[0].body).toEqual({ kind: expected });
  });
});

describe('Create Lead', () => {
  it('uses the field names of the Housecall Pro API', async () => {
    const address = { street: '123 Main St', city: 'Denver', state: 'CO', zip: '80201' };
    const { requests } = await run({
      action: 'create_lead',
      propsValue: { customer_id: 'cus_1', notes: 'Call back', assigned_employees: ['', ' pro_1 ', 'pro_2'], addresses: [address] },
    });
    expect(requests[0].body).toEqual({ customer_id: 'cus_1', note: 'Call back', assigned_employee_id: 'pro_1', address });
  });

  it('reads the ID of a mapped employee and leaves out empty lists', async () => {
    const mapped = await run({ action: 'create_lead', propsValue: { customer_id: 'cus_1', assigned_employees: [{ id: 'pro_3' }] } });
    expect(mapped.requests[0].body).toEqual({ customer_id: 'cus_1', assigned_employee_id: 'pro_3' });
    vi.restoreAllMocks();
    const empty = await run({ action: 'create_lead', propsValue: { customer_id: 'cus_1', assigned_employees: [], addresses: [] } });
    expect(empty.requests[0].body).toEqual({ customer_id: 'cus_1' });
  });
});

describe('Update Estimate Option Schedule', () => {
  const schedule = { estimate_id: 'est_1', option_id: 'opt_1', start_time: 'a', end_time: 'b', arrival_window_in_minutes: 0, notify: true, notify_pro: true };

  it('does not send an empty employee list', async () => {
    const { requests } = await run({ action: 'update_estimate_option_schedule', propsValue: { ...schedule, dispatched_employees: [] } });
    expect(requests[0].body).not.toHaveProperty('dispatched_employees');
  });

  it('sends the employees that are set', async () => {
    const dispatched_employees = [{ employee_id: 'pro_1' }];
    const { requests } = await run({ action: 'update_estimate_option_schedule', propsValue: { ...schedule, dispatched_employees } });
    expect(requests[0].body).toMatchObject({ dispatched_employees });
  });
});

describe('Custom API Call', () => {
  const call = ({ url, ...rest }: { url: string } & Record<string, unknown>) =>
    run({ action: 'custom_api_call', propsValue: { method: HttpMethod.GET, url: { url }, ...rest } });

  it.each(['/customers', `${BASE}/customers`])('sends the API key for %s', async (url) => {
    const { requests } = await call({ url });
    expect(requests[0]).toMatchObject({ url: `${BASE}/customers`, headers: { Authorization: `Token ${KEY}`, 'Content-Type': 'application/json' } });
  });

  it.each(['https://files.example.com/a.png', 'http://files.example.com/a.png', 'https://api.housecallpro.com.evil.example.com/x'])(
    'calls %s without the API key',
    async (url) => {
      const { requests } = await call({ url });
      expect(requests[0].url).toBe(url);
      expect(JSON.stringify(requests[0])).not.toContain(KEY);
    },
  );

  it.each(['http://api.housecallpro.com/customers', 'https://api.housecallpro.com:8443/x', 'https://a:b@api.housecallpro.com/x', 'ftp://files.example.com/x', 'https://'])(
    'refuses %s, or returns the error when Return Error as Output is on',
    async (url) => {
      await expect(call({ url })).rejects.toThrow('full URL under https://api.housecallpro.com');
      vi.restoreAllMocks();
      const { output, requests } = await call({ url, failsafe: true });
      expect(requests).toHaveLength(0);
      expect(output).toMatchObject({ response: { status: 0, body: expect.stringContaining('full URL under') } });
    },
  );

  it('passes lists, headers and a text body to the request unchanged', async () => {
    const { requests } = await call({
      url: '/jobs',
      method: HttpMethod.POST,
      headers: { 'X-Company-Id': 'c1' },
      queryParams: { ids: ['a', 'b'] },
      body_type: 'raw',
      body: { data: '{"a":1}' },
    });
    expect(requests[0]).toMatchObject({ queryParams: { ids: ['a', 'b'] }, body: '{"a":1}', headers: { 'X-Company-Id': 'c1', 'Content-Type': 'application/json' } });
  });

  it('leaves the JSON content type off a form upload', async () => {
    const { requests } = await call({
      url: '/jobs/job_1/attachments',
      method: HttpMethod.POST,
      body_type: 'form_data',
      body: { data: [{ fieldName: 'note', fieldType: 'text', textFieldValue: 'Hi' }] },
    });
    expect(requests[0].headers).not.toHaveProperty('Content-Type');
    expect(requests[0].headers?.['content-type']).toContain('multipart/form-data');
  });
});
