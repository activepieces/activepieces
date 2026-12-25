import { afterEach, describe, expect, it, vi } from 'vitest';
import { authkeyAuth } from '../src/lib/auth';
import { AUTHKEY_BALANCE_URL } from '../src/lib/common/client';
import { API_KEY, httpError, mockHttp, okResponse, requestOf } from './helpers';

const INVALID = { valid: false, error: 'Invalid API key. Copy it again from My Account > Profile.' };

afterEach(() => {
  vi.restoreAllMocks();
});

function validate({ auth }: { auth: string }) {
  const fn = authkeyAuth.validate;
  if (!fn) {
    throw new Error('validate missing');
  }
  return fn({ auth, server: { apiUrl: '', publicUrl: '', mintOidcToken: async () => '' } });
}

describe('authkeyAuth.validate', () => {
  it('accepts a key the balance endpoint answers for, trimming whitespace', async () => {
    const spy = mockHttp().mockResolvedValueOnce(okResponse({ body: { success: true, balance: 10 } }));
    expect(await validate({ auth: `  ${API_KEY}\n` })).toEqual({ valid: true });
    expect(requestOf({ spy }).url).toBe(AUTHKEY_BALANCE_URL);
    expect(requestOf({ spy }).queryParams).toEqual({ authkey: API_KEY });
  });

  it('rejects when the request fails', async () => {
    mockHttp().mockRejectedValueOnce(httpError({ status: 401, body: 'Unauthorized' }));
    expect(await validate({ auth: 'wrong' })).toEqual(INVALID);
  });

  it.each([[{ success: false }], ['Invalid authkey'], [{ message: 'Unauthorized access' }]])('rejects body %j', async (body) => {
    mockHttp().mockResolvedValueOnce(okResponse({ body }));
    expect(await validate({ auth: 'wrong' })).toEqual(INVALID);
  });

  it('rejects a blank key without a request', async () => {
    const spy = mockHttp();
    expect(await validate({ auth: '   ' })).toEqual(INVALID);
    expect(spy).not.toHaveBeenCalled();
  });
});
