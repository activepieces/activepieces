import '../src';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockHttp, props, validate } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1627 REST API requires login', () => {
  it('validate accepts creds when anonymous /wp-json is 401', async () => {
    const sent = mockHttp((req) => {
      if (!req.authentication) throw new Error('401');
      return { status: 200, headers: {}, body: [] };
    });
    expect((await validate({ auth: props })).valid).toBe(true);
    expect(sent.every((r) => r.authentication)).toBe(true);
  });
});
