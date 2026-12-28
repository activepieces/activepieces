import '../src';
import { HttpError } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wordpressCommon } from '../src/lib/common';
import { auth, mockHttp, optionsOf } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1630 post dropdown shows non-published posts', () => {
  it('asks for every status', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': '1' }, body: [] }));
    await optionsOf(wordpressCommon.post)({ auth });
    expect(sent[0].queryParams?.['status']).toBe('any');
  });

  it('falls back to the default when status any is not allowed', async () => {
    const sent = mockHttp((req) => {
      if (req.queryParams?.['status'] === 'any') {
        throw new HttpError({}, { status: 400, responseBody: { code: 'rest_invalid_param' } });
      }
      return { status: 200, headers: { 'x-wp-totalpages': '1' }, body: [{ id: 2, title: { rendered: 'b' } }] };
    });
    const result = await optionsOf(wordpressCommon.post)({ auth });
    expect(sent.length).toBe(2);
    expect(result.options.length).toBe(1);
  });
});
