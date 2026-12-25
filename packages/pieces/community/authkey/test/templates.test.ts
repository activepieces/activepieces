import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendEmailAction } from '../src/lib/actions/send-email';
import { sendOtpAction } from '../src/lib/actions/send-otp';
import { sendSmsTemplateAction } from '../src/lib/actions/send-sms-template';
import { authkeyTemplates } from '../src/lib/common/templates';
import { API_KEY, httpError, mockHttp, okResponse, propertyContext, requestOf, secretAuth } from './helpers';

const SMS_ROWS = {
  data: [
    { sid: '1001', temp_name: 'Welcome', temp_body: 'Dear {#name#}, welcome. Your mobile {#mobile#}.' },
    { sid: '2001', temp_name: 'Login OTP', temp_body: 'Your code is {#2fa#}' },
    { sid: '1001', temp_name: 'Duplicate', temp_body: '' },
    { temp_name: 'No id' },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authkeyTemplates.list', () => {
  it('posts the channel to getAllTemplate.php and maps rows, dropping duplicates and rows without an ID', async () => {
    const spy = mockHttp().mockResolvedValueOnce(okResponse({ body: JSON.stringify(SMS_ROWS) }));
    const templates = await authkeyTemplates.list({ apiKey: API_KEY, channel: 'sms' });
    expect(templates).toEqual([
      { key: '1001', label: 'Welcome (1001)', name: 'Welcome', body: 'Dear {#name#}, welcome. Your mobile {#mobile#}.' },
      { key: '2001', label: 'Login OTP (2001)', name: 'Login OTP', body: 'Your code is {#2fa#}' },
    ]);
    const request = requestOf({ spy });
    expect(request.url).toBe('https://console.authkey.io/restapi/getAllTemplate.php');
    expect(request.headers?.['Authorization']).toBe(`Basic ${API_KEY}`);
    expect(request.body).toEqual({ channel: 'sms' });
  });

  it('uses the channel-specific ID key and accepts a bare array', async () => {
    mockHttp().mockResolvedValueOnce(okResponse({ body: [{ wid: 7, template_name: 'Order' }] }));
    expect(await authkeyTemplates.list({ apiKey: API_KEY, channel: 'whatsapp' })).toEqual([
      { key: '7', label: 'Order (7)', name: 'Order', body: '' },
    ]);
  });
});

describe('authkeyTemplates.variables', () => {
  it('finds named, positional and WhatsApp-style placeholders, skipping {#2fa#}, reserved names and repeats', () => {
    expect(
      authkeyTemplates.variables({ body: 'Hi {#name#} {#name#}, {#var#} and {#var#}, code {#2fa#}, {#email#}, {{1}}' })
    ).toEqual([
      { key: 'name', label: 'Variable {#name#}' },
      { key: 'var1', label: 'Variable 1 ({#var#})' },
      { key: 'var2', label: 'Variable 2 ({#var#})' },
      { key: '1', label: 'Variable {{1}}' },
    ]);
  });
});

describe('authkeyTemplates.collectVariables', () => {
  it('merges manual entries with detected fields, detected winning', () => {
    expect(
      authkeyTemplates.collectVariables({ fields: { preview: 'x', var_name: 'Rahul', manual: { name: 'old', city: 'Delhi' } } })
    ).toEqual({ name: 'Rahul', city: 'Delhi' });
    expect(authkeyTemplates.collectVariables({ fields: undefined })).toEqual({});
  });
});

describe('template dropdown', () => {
  it('asks for a connection first', async () => {
    const result = await sendSmsTemplateAction.props.sid.options({}, propertyContext());
    expect(result).toEqual({ disabled: true, options: [], placeholder: 'Connect your Authkey account first' });
  });

  it('lists templates by name', async () => {
    mockHttp().mockResolvedValueOnce(okResponse({ body: SMS_ROWS }));
    const result = await sendSmsTemplateAction.props.sid.options({ auth: secretAuth() }, propertyContext());
    expect(result).toEqual({
      disabled: false,
      options: [
        { label: 'Welcome (1001)', value: '1001' },
        { label: 'Login OTP (2001)', value: '2001' },
      ],
    });
  });

  it('shows only {#2fa#} templates for Send OTP', async () => {
    mockHttp().mockResolvedValueOnce(okResponse({ body: SMS_ROWS }));
    const result = await sendOtpAction.props.sid.options({ auth: secretAuth() }, propertyContext());
    expect(result.options).toEqual([{ label: 'Login OTP (2001)', value: '2001' }]);
  });

  it('explains an empty account and a failed request', async () => {
    mockHttp().mockResolvedValueOnce(okResponse({ body: { data: [] } }));
    expect((await sendEmailAction.props.mid.options({ auth: secretAuth() }, propertyContext())).placeholder).toBe(
      'No email templates found in your Authkey account. Create one in the Authkey console first.'
    );
    mockHttp().mockRejectedValueOnce(httpError({ status: 401, body: 'Unauthorized' }));
    const failed = await sendEmailAction.props.mid.options({ auth: secretAuth() }, propertyContext());
    expect(failed.disabled).toBe(true);
    expect(failed.placeholder).toContain('Could not load templates from Authkey. Authkey rejected the API key');
  });
});

describe('template details', () => {
  it('shows a preview and one required field per detected variable', async () => {
    mockHttp().mockResolvedValueOnce(okResponse({ body: SMS_ROWS }));
    const props = await sendSmsTemplateAction.props.variables.props({ auth: secretAuth(), sid: '1001' }, propertyContext());
    expect(Object.keys(props)).toEqual(['preview', 'var_name']);
    expect(props['var_name'].required).toBe(true);
    expect(props['preview'].description ?? JSON.stringify(props['preview'])).toContain('Template Preview');
  });

  it('offers manual variables when none are detected', async () => {
    mockHttp().mockResolvedValueOnce(okResponse({ body: { data: [{ sid: '3001', temp_body: 'Plain text' }] } }));
    const props = await sendSmsTemplateAction.props.variables.props({ auth: secretAuth(), sid: '3001' }, propertyContext());
    expect(Object.keys(props)).toEqual(['preview', 'manual']);
  });

  it('is empty until a template is picked', async () => {
    const spy = mockHttp();
    expect(await sendSmsTemplateAction.props.variables.props({ auth: secretAuth() }, propertyContext())).toEqual({});
    expect(spy).not.toHaveBeenCalled();
  });
});
