import { createHmac } from 'crypto';
import { describe, expect, it } from 'vitest';
import { feishuLarkCommons } from './common';

describe('feishuLarkCommons.sign', () => {
  it('matches the Feishu signature algorithm', () => {
    const timestamp = '1700000000';
    const secret = 'test-secret';
    const expected = createHmac('sha256', `${timestamp}\n${secret}`)
      .update('')
      .digest('base64');
    expect(feishuLarkCommons.sign({ timestamp, secret })).toBe(expected);
  });

  it('leaves the body unsigned without a secret', () => {
    const body = { msg_type: 'text', content: { text: 'hi' } };
    expect(feishuLarkCommons.buildSignedBody({ body, secret: undefined })).toBe(body);
  });

  it('adds timestamp and sign with a secret', () => {
    const body = { msg_type: 'text', content: { text: 'hi' } };
    const signed = feishuLarkCommons.buildSignedBody({ body, secret: 's' });
    expect(signed).toMatchObject(body);
    expect('timestamp' in signed && 'sign' in signed).toBe(true);
  });
});
