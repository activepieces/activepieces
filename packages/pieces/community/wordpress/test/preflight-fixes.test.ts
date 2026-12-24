import '../src';
import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wordpressCommon } from '../src/lib/common';
import { wordpressApi } from '../src/lib/common/client';
import { auth, mockHttp, optionsOf, props, validate, SITE } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('preflight fixes', () => {
  it('authors treats rest_user_invalid_page_number as end of list', async () => {
    const sent = mockHttp((req) => {
      const page = Number(req.queryParams?.['page']);
      if (page >= 2) {
        throw new HttpError({}, { status: 400, responseBody: { code: 'rest_user_invalid_page_number', message: 'bad page' } });
      }
      return { status: 200, headers: {}, body: Array.from({ length: 100 }, (_, i) => ({ id: i, name: 'n' })) };
    });
    const result = await optionsOf(wordpressCommon.authors)({ auth });
    expect(sent.length).toBe(2);
    expect(result.disabled).not.toBe(true);
    expect(result.options.length).toBe(100);
  });

  it('write with 2xx non-JSON says the change may be saved', async () => {
    mockHttp(() => ({ status: 201, headers: {}, body: '<html></html>' }));
    await expect(
      wordpressApi.sendRequest({ method: HttpMethod.POST, url: `${SITE}/wp-json/wp/v2/posts`, body: {} })
    ).rejects.toThrow(/may already have saved the change[\s\S]*Permalinks/);
  });

  it('read with non-JSON keeps the plain message', async () => {
    mockHttp(() => ({ status: 200, headers: {}, body: '<html></html>' }));
    const error = await wordpressApi.sendRequest({ method: HttpMethod.GET, url: `${SITE}/wp-json/wp/v2/posts` }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toContain('Permalinks');
    expect(String(error)).not.toContain('may already have saved');
  });

  it('503 strips style and script blocks', async () => {
    mockHttp(() => {
      throw new HttpError({}, {
        status: 503,
        responseBody: '<html><head><style type="text/css">html { background: #f1f1f1; }</style><script>var x = 1;</script></head><body id="error-page"><div class="wp-die-message">Briefly unavailable for scheduled maintenance.</div></body></html>',
      });
    });
    const result = await validate({ auth: props });
    expect(result.error).toContain('Briefly unavailable for scheduled maintenance.');
    expect(result.error).not.toContain('background');
    expect(result.error).not.toContain('var x');
  });
});
