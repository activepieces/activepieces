import { httpClient, HttpError } from '@activepieces/pieces-common';
import { createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vapiAuth } from '../src/lib/auth';
import { vapiProps } from '../src/lib/common/props';
import { findPhoneNumber } from '../src/lib/actions/find-phone-number';
import { createSquad } from '../src/lib/actions/create-squad';
import { updateAssistantSettings } from '../src/lib/actions/update-assistant-settings';

const AUTH = { secret_text: 'key-1' };

function run({ action, propsValue }: { action: { run: unknown }; propsValue: Record<string, unknown> }): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  const runFn = action.run;
  if (typeof runFn !== 'function') {
    throw new Error('action has no run');
  }
  return Promise.resolve(Reflect.apply(runFn, action, [{ ...base, propsValue, auth: AUTH }]));
}

function loadOptions({ auth }: { auth: unknown }): Promise<unknown> {
  const dropdown = vapiProps.assistantDropdown({ required: true });
  const options = Reflect.get(dropdown, 'options');
  if (typeof options !== 'function') {
    throw new Error('dropdown has no options');
  }
  return Promise.resolve(Reflect.apply(options, dropdown, [{ auth }, {}]));
}

function validate({ auth }: { auth: string }): Promise<unknown> {
  const fn = vapiAuth.validate;
  if (typeof fn !== 'function') {
    throw new Error('auth has no validate');
  }
  return Promise.resolve(Reflect.apply(fn, vapiAuth, [{ auth }]));
}

function httpError({ status }: { status: number }): HttpError {
  return new HttpError({}, { status, responseBody: { message: 'nope' } });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('resource dropdowns', () => {
  it('labels assistants by name and id and asks Vapi for one more than it shows', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: [{ id: 'a1', name: 'Riley' }, { id: 'a2' }] });
    const result = await loadOptions({ auth: AUTH });
    expect(result).toEqual({
      disabled: false,
      options: [
        { label: 'Riley (a1)', value: 'a1' },
        { label: 'a2', value: 'a2' },
      ],
      placeholder: undefined,
    });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ limit: '1001' });
  });

  it('shows the first-1000 note only when more than 1000 exist', async () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, name: `bot ${i}` }));
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValueOnce({ status: 200, headers: {}, body: many(1000) });
    expect(await loadOptions({ auth: AUTH })).toMatchObject({ placeholder: undefined });
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValueOnce({ status: 200, headers: {}, body: many(1001) });
    const result = await loadOptions({ auth: AUTH });
    expect(result).toMatchObject({ placeholder: expect.stringContaining('Showing the first 1000') });
    expect(Reflect.get(Object(result), 'options')).toHaveLength(1000);
  });

  it('asks for a connection first and shows a load error as text', async () => {
    expect(await loadOptions({ auth: undefined })).toMatchObject({ disabled: true, placeholder: 'Connect your Vapi account first.' });
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('network down'));
    expect(await loadOptions({ auth: AUTH })).toMatchObject({ disabled: true, options: [] });
  });
});

describe('auth validate', () => {
  it('accepts a working key', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: [] });
    expect(await validate({ auth: 'k' })).toEqual({ valid: true });
  });

  it('names the Private key on a 401', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(httpError({ status: 401 }));
    expect(await validate({ auth: 'k' })).toMatchObject({ valid: false, error: expect.stringContaining('Private API key') });
  });

  it('gives the reason on other failures', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('getaddrinfo ENOTFOUND api.vapi.ai'));
    expect(await validate({ auth: 'k' })).toMatchObject({ valid: false, error: expect.stringContaining('ENOTFOUND') });
  });
});

describe('fixes from the review', () => {
  it('find_phone_number matches a name with a digit by name only', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: [
        { id: 'p1', name: 'Line 1', number: '+15550001111' },
        { id: 'p2', name: 'Sales', number: '+15550002222' },
      ],
    });
    const result = await run({ action: findPhoneNumber, propsValue: { numberOrNameContains: 'Line 1' } });
    expect(result).toMatchObject({ phoneNumbers: [{ id: 'p1' }] });
  });

  it('create_squad takes assistant objects mapped from Find Assistant', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { id: 's1', members: [] } });
    await run({ action: createSquad, propsValue: { name: 'S', assistantIds: [{ id: 'a1', name: 'Riley' }, 'a2'] } });
    expect(spy.mock.calls[0][0].body).toMatchObject({ members: [{ assistantId: 'a1' }, { assistantId: 'a2' }] });
  });

  it('create_squad refuses an object with no id instead of dropping it', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await expect(run({ action: createSquad, propsValue: { name: 'S', assistantIds: [{ name: 'Riley' }] } })).rejects.toThrow(
      'Map the id field'
    );
  });

  it('update_assistant_settings leaves a whitespace-only name unchanged', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { id: 'a1', name: 'Riley' } });
    await run({ action: updateAssistantSettings, propsValue: { assistantId: 'a1', name: '   ', firstMessage: 'Hi' } });
    const patch = spy.mock.calls.find((call) => call[0].method === 'PATCH');
    expect(patch?.[0].body).toEqual({ firstMessage: 'Hi' });
  });
});

describe('Vapi variables', () => {
  it('turns [[name]] and the agent path { {name}} into Vapi {{name}} and leaves other text alone', async () => {
    const { vapiUtils } = await import('../src/lib/common/vapi-api');
    expect(vapiUtils.withVapiVariables('Hi [[customerName]], order [[ order.id ]]')).toBe('Hi {{customerName}}, order {{order.id}}');
    expect(vapiUtils.withVapiVariables('Hi { {customerName}}')).toBe('Hi {{customerName}}');
    expect(vapiUtils.withVapiVariables('[1, 2] and [[ ]] stay')).toBe('[1, 2] and [[ ]] stay');
  });

  it('update_assistant_settings sends the system prompt with Vapi variables', async () => {
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { id: 'a1', model: { provider: 'openai', model: 'gpt-4o', messages: [] } } })
      .mockResolvedValue({ status: 200, headers: {}, body: { id: 'a1' } });
    await run({ action: updateAssistantSettings, propsValue: { assistantId: 'a1', systemPrompt: 'Greet [[customerName]].' } });
    const patch = spy.mock.calls.find((call) => call[0].method === 'PATCH');
    expect(patch?.[0].body).toMatchObject({ model: { messages: [{ role: 'system', content: 'Greet {{customerName}}.' }] } });
  });
});
