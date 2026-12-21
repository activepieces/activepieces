import { HttpMethod } from '@activepieces/pieces-common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authkey } from '../src';
import { makeVoiceCallAction } from '../src/lib/actions/make-voice-call';
import { sendEmailAction } from '../src/lib/actions/send-email';
import { sendOtpAction } from '../src/lib/actions/send-otp';
import { sendSmsAction } from '../src/lib/actions/send-sms';
import { sendSmsTemplateAction } from '../src/lib/actions/send-sms-template';
import { sendWhatsappAction } from '../src/lib/actions/send-whatsapp';
import { verifyOtpAction } from '../src/lib/actions/verify-otp';
import {
  AUTHKEY_2FA_VERIFY_URL,
  AUTHKEY_API_URL,
  AUTHKEY_WHATSAPP_URL,
} from '../src/lib/common/client';
import { API_KEY, httpError, mockHttp, okResponse, requestOf, runAction } from './helpers';

let spy: ReturnType<typeof mockHttp>;
const SENT = { LogID: 'abc123', Message: 'Submitted Successfully' };

beforeEach(() => {
  spy = mockHttp().mockResolvedValue(okResponse({ body: JSON.stringify(SENT) }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('piece definition', () => {
  it('registers all seven actions with the expected classifications', () => {
    const actions = authkey.actions();
    expect(Object.keys(actions).sort()).toEqual(
      [
        'make_voice_call',
        'send_email',
        'send_otp',
        'send_sms',
        'send_sms_template',
        'send_whatsapp_template',
        'verify_otp',
      ].sort()
    );
    expect(actions['verify_otp'].classification).toBe('READ');
    expect(actions['verify_otp'].aiMetadata?.idempotent).toBe(true);
    for (const name of ['send_sms', 'send_sms_template', 'send_whatsapp_template', 'make_voice_call', 'send_email', 'send_otp']) {
      expect(actions[name].classification).toBe('WRITE');
      expect(actions[name].aiMetadata?.idempotent).toBe(false);
    }
  });
});

describe('Send SMS', () => {
  const base = { country_code: '+91', mobile: '98765 43210', message: 'Hello', sender: 'AUTHKY' };

  it('sends text with DLT IDs, unicode and voice options', async () => {
    const result = await runAction({
      action: sendSmsAction,
      propsValue: { ...base, pe_id: '1201', template_id: '1707', is_unicode: true, voice: 'Hi', fb1voice: '' },
    });
    expect(result).toEqual(SENT);
    const request = requestOf({ spy });
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe(AUTHKEY_API_URL);
    expect(request.queryParams).toEqual({
      authkey: API_KEY,
      country_code: '91',
      mobile: '9876543210',
      sms: 'Hello',
      sender: 'AUTHKY',
      pe_id: '1201',
      template_id: '1707',
      is_unicode: '1',
      voice: 'Hi',
    });
  });

  it('omits is_unicode when unchecked', async () => {
    await runAction({ action: sendSmsAction, propsValue: { ...base, is_unicode: false } });
    expect(requestOf({ spy }).queryParams).not.toHaveProperty('is_unicode');
  });

  it.each([
    ['message', { message: '  ' }, 'Message is required.'],
    ['sender', { sender: '' }, 'Sender ID is required.'],
    ['mobile', { mobile: '' }, 'Mobile Number is required.'],
    ['mobile letters', { mobile: 'abc' }, 'Mobile Number must contain digits only'],
  ])('rejects missing %s before sending', async (_name, override, message) => {
    await expect(runAction({ action: sendSmsAction, propsValue: { ...base, ...override } })).rejects.toThrow(message);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Send SMS Using Template', () => {
  it('sends sid with variables and filters reserved names', async () => {
    await runAction({
      action: sendSmsTemplateAction,
      propsValue: {
        country_code: '91',
        mobile: '9876543210',
        sid: '1001',
        variables: { var_name: 'Twinkle', var_otp: '1234', manual: { mobile: '0000000000', authkey: 'evil' } },
      },
    });
    expect(requestOf({ spy }).queryParams).toEqual({
      authkey: API_KEY,
      country_code: '91',
      mobile: '9876543210',
      sid: '1001',
      name: 'Twinkle',
      otp: '1234',
    });
  });

  it('rejects a missing SID and an empty variable', async () => {
    await expect(runAction({ action: sendSmsTemplateAction, propsValue: { country_code: '91', mobile: '1', sid: '' } })).rejects.toThrow(
      'SMS Template is required.'
    );
    await expect(
      runAction({ action: sendSmsTemplateAction, propsValue: { country_code: '91', mobile: '1', sid: '1', variables: { var_name: '' } } })
    ).rejects.toThrow('Variable "name" is empty.');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Send WhatsApp Template Message', () => {
  const base = { country_code: '91', mobile: '9876543210', wid: '101' };

  it('sends a text template as JSON with Basic auth', async () => {
    await runAction({ action: sendWhatsappAction, propsValue: { ...base, type: 'text', body_values: { manual: { var1: 'Rahul' } }, header_file_url: 'https://ignored.pdf' } });
    const request = requestOf({ spy });
    expect(request.method).toBe(HttpMethod.POST);
    expect(request.url).toBe(AUTHKEY_WHATSAPP_URL);
    expect(request.headers?.['Authorization']).toBe(`Basic ${API_KEY}`);
    expect(request.body).toEqual({ country_code: '91', mobile: '9876543210', wid: '101', type: 'text', bodyValues: { var1: 'Rahul' } });
  });

  it('sends a media template with header values', async () => {
    await runAction({
      action: sendWhatsappAction,
      propsValue: { ...base, type: 'media', header_file_name: 'Invoice', header_file_url: 'https://example.com/a.pdf' },
    });
    expect(requestOf({ spy }).body).toEqual({
      country_code: '91',
      mobile: '9876543210',
      wid: '101',
      type: 'media',
      headerValues: { headerFileName: 'Invoice', headerData: 'https://example.com/a.pdf' },
    });
  });

  it('rejects media without a URL or with a non-http URL', async () => {
    await expect(runAction({ action: sendWhatsappAction, propsValue: { ...base, type: 'media' } })).rejects.toThrow(
      'Header File URL is required when Message Type is Media.'
    );
    await expect(runAction({ action: sendWhatsappAction, propsValue: { ...base, type: 'media', header_file_url: 'ftp://x' } })).rejects.toThrow(
      'must be a public link starting with https://'
    );
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Make Voice Call', () => {
  const base = { country_code: '91', mobile: '9876543210' };

  it('sends text voice with fallback SMS and sender', async () => {
    await runAction({ action: makeVoiceCallAction, propsValue: { ...base, voice: 'Hello', fb1sms: 'Missed you', sender: 'AUTHKY', variables: { var_name: 'x' } } });
    expect(requestOf({ spy }).queryParams).toEqual({
      authkey: API_KEY,
      country_code: '91',
      mobile: '9876543210',
      voice: 'Hello',
      fb1sms: 'Missed you',
      sender: 'AUTHKY',
    });
  });

  it('sends a voice template with variables and no stray sender', async () => {
    await runAction({ action: makeVoiceCallAction, propsValue: { ...base, vid: '1001', variables: { var_name: 'Twinkle' }, sender: 'AUTHKY' } });
    expect(requestOf({ spy }).queryParams).toEqual({ authkey: API_KEY, country_code: '91', mobile: '9876543210', vid: '1001', name: 'Twinkle' });
  });

  it.each([
    ['neither message nor VID', {}, 'Fill Voice Message or pick a Voice Template'],
    ['both message and VID', { voice: 'a', vid: '1' }, 'Fill only one of Voice Message or Voice Template'],
    ['fallback SMS without sender', { voice: 'a', fb1sms: 'b' }, 'Sender ID is required when Fallback SMS Message is filled.'],
  ])('rejects %s', async (_name, override, message) => {
    await expect(runAction({ action: makeVoiceCallAction, propsValue: { ...base, ...override } })).rejects.toThrow(message);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Send Email', () => {
  it('sends mid and variables', async () => {
    await runAction({ action: sendEmailAction, propsValue: { email: ' test@example.com ', mid: '1001', variables: { var_name: 'Twinkle', manual: { email: 'other@x.com' } } } });
    expect(requestOf({ spy }).queryParams).toEqual({ authkey: API_KEY, email: 'test@example.com', mid: '1001', name: 'Twinkle' });
  });

  it('rejects an invalid email or missing MID', async () => {
    await expect(runAction({ action: sendEmailAction, propsValue: { email: 'nope', mid: '1' } })).rejects.toThrow('is not a valid email address');
    await expect(runAction({ action: sendEmailAction, propsValue: { email: 'a@b.co', mid: ' ' } })).rejects.toThrow('Email Template is required.');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Send OTP and Verify OTP', () => {
  it('sends the OTP template and returns the LogID', async () => {
    const result = await runAction({ action: sendOtpAction, propsValue: { country_code: '91', mobile: '9876543210', sid: '2001' } });
    expect(result).toEqual(SENT);
    expect(requestOf({ spy }).queryParams).toEqual({ authkey: API_KEY, country_code: '91', mobile: '9876543210', sid: '2001' });
  });

  it('verifies against the 2FA endpoint', async () => {
    spy.mockResolvedValueOnce(okResponse({ body: '{"status":true,"message":"Valid OTP"}' }));
    const result = await runAction({ action: verifyOtpAction, propsValue: { logid: ' abc123 ', otp: ' 4821 ', channel: 'SMS' } });
    expect(result).toEqual({ status: true, message: 'Valid OTP' });
    const request = requestOf({ spy });
    expect(request.url).toBe(AUTHKEY_2FA_VERIFY_URL);
    expect(request.queryParams).toEqual({ authkey: API_KEY, channel: 'SMS', otp: '4821', logid: 'abc123' });
  });

  it('rejects a missing LogID', async () => {
    await expect(runAction({ action: verifyOtpAction, propsValue: { logid: '', otp: '1', channel: 'SMS' } })).rejects.toThrow('LogID is required.');
  });
});

describe('error propagation', () => {
  it.each([
    ['Send SMS Using Template', sendSmsTemplateAction, { country_code: '91', mobile: '1', sid: '1' }],
    ['WhatsApp', sendWhatsappAction, { country_code: '91', mobile: '1', wid: '1', type: 'text' }],
    ['Verify OTP', verifyOtpAction, { logid: 'abc', otp: '1', channel: 'SMS' }],
  ])('%s surfaces the Authkey error', async (_name, action, propsValue) => {
    spy.mockRejectedValueOnce(httpError({ status: 400, body: 'DLT template mismatch' }));
    await expect(runAction({ action, propsValue })).rejects.toThrow('Authkey could not process the request (HTTP 400): DLT template mismatch.');
  });
});
