import '../src';
import { HttpError } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockHttp, props, validate } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('validate during maintenance mode', () => {
  it('503 says temporarily unavailable and keeps the WordPress message', async () => {
    mockHttp(() => {
      throw new HttpError({}, { status: 503, responseBody: '<h1>Briefly unavailable for scheduled maintenance. Check back in a minute.</h1>' });
    });
    const result = await validate({ auth: props });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('temporarily unavailable');
    expect(result.error).toContain('Briefly unavailable for scheduled maintenance');
    expect(result.error).not.toContain('Permalinks');
  });

  it('other statuses keep the REST API message', async () => {
    mockHttp(() => {
      throw new HttpError({}, { status: 404, responseBody: 'nope' });
    });
    expect((await validate({ auth: props })).error).toContain('Permalinks');
  });
});
