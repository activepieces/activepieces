import { HttpMethod } from '@activepieces/pieces-common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supacrm } from '../src/index';
import { findPerson } from '../src/lib/actions/find-person';
import { logLine } from '../src/lib/actions/log-line';
import { whoNeedsMe } from '../src/lib/actions/who-needs-me';
import { supacrmClient } from '../src/lib/common/client';
import { httpError, runAction, toolAnswer } from './helpers';

const sendRequest = vi.fn();

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return {
    ...actual,
    httpClient: {
      sendRequest: (...args: unknown[]) => sendRequest(...args),
    },
  };
});

const NOBODY = { ok: false, error: 'nobody', message: 'Nobody in the book matches "lena@orchard.com".', fix: { closest: [{ key: 'p1', name: 'Lena Parks' }] } };

beforeEach(() => {
  sendRequest.mockReset();
});

describe('piece', () => {
  it('exposes the three actions and the custom API call', () => {
    expect(Object.keys(supacrm.actions())).toEqual([
      'supacrm_log_line',
      'supacrm_find_person',
      'supacrm_who_needs_me',
      'custom_api_call',
    ]);
  });
});

describe('Log a Line About a Person', () => {
  it('calls supacrm_log on the hosted app with the trimmed key, the line and the reminder', async () => {
    sendRequest.mockResolvedValueOnce(toolAnswer({ value: { ok: true, person: 'p1' } }));
    const result = await runAction({
      action: logLine,
      propsValue: {
        person: ' lena@orchard.com ',
        channel: 'email',
        outcome: 'replied',
        note: 'Yes, send it over.',
        at: '2026-12-04T10:00:00+01:00',
        reminder_due: 'in 2 weeks',
        reminder_channel: 'linkedin',
        reminder_what: 'LinkedIn: send Lena the case study.',
      },
    });
    const request = sendRequest.mock.calls[0][0];
    expect(request.method).toBe(HttpMethod.POST);
    expect(request.url).toBe('https://app.supacrm.ai/mcp');
    expect(request.headers).toMatchObject({ Authorization: 'Bearer bk_test', Accept: 'application/json, text/event-stream' });
    expect(request.body).toEqual({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'supacrm_log',
        arguments: {
          person: 'lena@orchard.com',
          done: { channel: 'email', outcome: 'replied', note: 'Yes, send it over.', at: '2026-12-04T09:00:00.000Z' },
          next: { channel: 'linkedin', due: 'in 2 weeks', what: 'LinkedIn: send Lena the case study.' },
        },
      },
    });
    expect(result).toEqual({ ok: true, person: 'p1' });
  });

  it('refuses a reminder date without its channel and sentence before calling', async () => {
    await expect(
      runAction({ action: logLine, propsValue: { person: 'Lena', channel: 'call', outcome: 'talked', reminder_due: 'friday' } })
    ).rejects.toThrow(/Reminder Channel/);
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('fails with the reason supacrm gave when nobody matches and Add If Missing is off', async () => {
    sendRequest.mockResolvedValueOnce(toolAnswer({ value: NOBODY, refused: true }));
    await expect(
      runAction({ action: logLine, propsValue: { person: 'lena@orchard.com', channel: 'email', outcome: 'sent' } })
    ).rejects.toThrow(/Nobody in the book matches/);
    expect(sendRequest).toHaveBeenCalledTimes(1);
  });

  it('adds the person as a lead with the same line when Add If Missing is on', async () => {
    sendRequest
      .mockResolvedValueOnce(toolAnswer({ value: NOBODY, refused: true }))
      .mockResolvedValueOnce(toolAnswer({ value: { ok: true, added: true } }));
    const result = await runAction({
      action: logLine,
      baseUrl: 'https://crm.example.com/mcp/',
      propsValue: {
        person: 'lena@orchard.com',
        channel: 'email',
        outcome: 'sent',
        create_if_missing: true,
        new_name: 'Lena Park',
        new_company: 'Orchard',
      },
    });
    const request = sendRequest.mock.calls[1][0];
    expect(request.url).toBe('https://crm.example.com/mcp');
    expect(request.body.params.arguments).toEqual({
      lead: { name: 'Lena Park', email: 'lena@orchard.com', company: 'Orchard' },
      done: { channel: 'email', outcome: 'sent' },
    });
    expect(result).toEqual({ ok: true, added: true });
  });

  it('turns an unknown key into a message that says where keys are made', async () => {
    sendRequest.mockRejectedValueOnce(httpError({ status: 401, body: { error: 'invalid_token' } }));
    await expect(
      runAction({ action: logLine, propsValue: { person: 'Lena', channel: 'call', outcome: 'talked' } })
    ).rejects.toThrow(/Your personal keys/);
  });
});

describe('Find a Person', () => {
  it('returns the record under person', async () => {
    sendRequest.mockResolvedValueOnce(toolAnswer({ value: { key: 'p1', identity: { name: 'Lena Park' }, done: [] } }));
    const result = await runAction({ action: findPerson, propsValue: { person: 'Lena Park' } });
    expect(sendRequest.mock.calls[0][0].body.params).toEqual({ name: 'supacrm_ask', arguments: { person: 'Lena Park' } });
    expect(result).toEqual({ found: true, person: { key: 'p1', identity: { name: 'Lena Park' }, done: [] }, message: null, closest: [] });
  });

  it('answers found=false with the closest names instead of failing the flow', async () => {
    sendRequest.mockResolvedValueOnce(toolAnswer({ value: NOBODY, refused: true }));
    const result = await runAction({ action: findPerson, propsValue: { person: 'lena@orchard.com' } });
    expect(result).toMatchObject({ found: false, person: null, closest: [{ key: 'p1', name: 'Lena Parks' }] });
  });
});

describe('Who Needs Me Today', () => {
  it('asks for the short list with no arguments', async () => {
    sendRequest.mockResolvedValueOnce(toolAnswer({ value: { todo: [], counts: {} } }));
    const result = await runAction({ action: whoNeedsMe, propsValue: { list: 'today', after: 'ignored' } });
    expect(sendRequest.mock.calls[0][0].body.params).toEqual({ name: 'supacrm_ask', arguments: {} });
    expect(result).toEqual({ todo: [], counts: {} });
  });

  it('pages the later reminders', async () => {
    sendRequest.mockResolvedValueOnce(toolAnswer({ value: { todo: [] } }));
    await runAction({ action: whoNeedsMe, propsValue: { list: 'later', after: 'p9' } });
    expect(sendRequest.mock.calls[0][0].body.params.arguments).toEqual({ lane: 'later', after: 'p9' });
  });
});

describe('client', () => {
  it('rejects a Server URL that carries a query or credentials', () => {
    expect(() => supacrmClient.baseUrl({ value: 'https://user:pw@crm.example.com' })).toThrow();
    expect(() => supacrmClient.baseUrl({ value: 'https://crm.example.com?x=1' })).toThrow();
    expect(supacrmClient.baseUrl({ value: '  ' })).toBe('https://app.supacrm.ai');
  });

  it('reads a JSON-RPC error as a failure', async () => {
    sendRequest.mockResolvedValueOnce({ status: 200, headers: {}, body: { jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'bad' } } });
    await expect(supacrmClient.listTools({ apiKey: 'bk_x', baseUrl: undefined })).rejects.toThrow(/bad/);
  });
});
