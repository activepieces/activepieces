import '../src';
import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wordpressCommon } from '../src/lib/common';
import { WordpressApiError, wordpressApi } from '../src/lib/common/client';
import { createWordPressPost } from '../src/lib/actions/create-post.action';
import { createWordPressPage } from '../src/lib/actions/create-page.action';
import { getWordPressPost } from '../src/lib/actions/get-post.action';
import { updateWordPressPost } from '../src/lib/actions/update-post.action';
import { wordpress } from '../src';
import { auth, mockHttp, optionsOf, props, runAction, SITE, validate } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

const slashAuth = { ...auth, props: { ...props, website_url: `${SITE}//  ` } };

describe('validate error paths', () => {
  for (const status of [401, 403]) {
    it(`${status} says credentials are invalid`, async () => {
      mockHttp(() => {
        throw new HttpError({}, { status, responseBody: { code: 'rest_forbidden', message: 'no' } });
      });
      expect((await validate({ auth: props })).error).toContain('Credentials are invalid');
    });
  }

  it('401 keeps the WordPress code and message and the header hint', async () => {
    mockHttp(() => {
      throw new HttpError({}, { status: 401, responseBody: { code: 'rest_not_logged_in', message: 'You are not currently logged in.' } });
    });
    const error = (await validate({ auth: props })).error;
    expect(error).toContain('rest_not_logged_in: You are not currently logged in.');
    expect(error).toContain('Authorization header');
  });

  it('other HttpError points to the REST API', async () => {
    mockHttp(() => {
      throw new HttpError({}, { status: 500, responseBody: 'boom' });
    });
    expect((await validate({ auth: props })).error).toContain('REST API is not reachable');
  });

  it('non-HttpError says could not reach', async () => {
    mockHttp(() => {
      throw new Error('ENOTFOUND');
    });
    expect((await validate({ auth: props })).error).toContain('Could not reach');
  });

  it('does not double the period after a WordPress message', async () => {
    mockHttp(() => {
      throw new HttpError({}, { status: 401, responseBody: { code: 'rest_not_logged_in', message: 'You are not currently logged in.' } });
    });
    const error = (await validate({ auth: props })).error ?? '';
    expect(error).not.toContain('..');
    expect(error.endsWith('logged in.')).toBe(true);
  });

  it('adds a period when the WordPress message has none', async () => {
    mockHttp(() => {
      throw new HttpError({}, { status: 403, responseBody: { code: 'rest_forbidden' } });
    });
    expect((await validate({ auth: props })).error?.endsWith('rest_forbidden.')).toBe(true);
  });

  it('refuses a bare trailing ? or #', async () => {
    mockHttp(() => ({ status: 200, headers: {}, body: [] }));
    expect((await validate({ auth: { ...props, website_url: `${SITE}/?` } })).valid).toBe(false);
    expect((await validate({ auth: { ...props, website_url: `${SITE}#` } })).valid).toBe(false);
  });

  it('refuses a query or fragment', async () => {
    mockHttp(() => ({ status: 200, headers: {}, body: [] }));
    expect((await validate({ auth: { ...props, website_url: `${SITE}/?a=1` } })).valid).toBe(false);
    expect((await validate({ auth: { ...props, website_url: `${SITE}/#x` } })).valid).toBe(false);
  });
});

describe('redirect handling', () => {
  it('GET follows redirects like main', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: {}, body: { id: 5 } }));
    await runAction({ action: getWordPressPost, propsValue: { id: 5 } });
    expect(sent[0].followRedirects).toBeUndefined();
  });

  it('POST refuses a redirect', async () => {
    const sent = mockHttp(() => ({ status: 308, headers: { location: 'https://www.blog.example.com/' }, body: '' }));
    await expect(
      wordpressApi.request({ auth, method: HttpMethod.POST, path: '/posts', body: {} }),
    ).rejects.toThrow('redirects to https://www.blog.example.com/');
    expect(sent[0].followRedirects).toBe(false);
  });

  it('304 is not a redirect', async () => {
    mockHttp(() => ({ status: 304, headers: { location: 'https://x.example.com/' }, body: { id: 1 } }));
    await expect(
      wordpressApi.request({ auth, method: HttpMethod.POST, path: '/posts', body: {} }),
    ).resolves.toBeDefined();
  });
});

describe('custom api call', () => {
  it('base URL strips a trailing slash', async () => {
    const urlProp = wordpress.actions()['custom_api_call'].props['url'];
    const loader = Reflect.get(urlProp, 'props');
    if (typeof loader !== 'function') {
      throw new Error('url props missing');
    }
    const result: unknown = await Reflect.apply(loader, urlProp, [{ auth: { ...auth, props: { ...props, website_url: ` ${SITE}/ ` } } }, {}]);
    const inner: unknown = typeof result === 'object' && result !== null ? Reflect.get(result, 'url') : undefined;
    const defaultValue: unknown = typeof inner === 'object' && inner !== null ? Reflect.get(inner, 'defaultValue') : undefined;
    expect(defaultValue).toBe(`${SITE}/wp-json/wp/v2`);
  });
});

describe('raw actions', () => {
  it('trailing slash builds single-slash paths', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: {}, body: { id: 5 } }));
    await runAction({ action: getWordPressPost, propsValue: { id: 5 }, authOverride: slashAuth });
    expect(sent[0].url).toBe(`${SITE}/wp-json/wp/v2/posts/5`);
  });

  for (const [name, action, propsValue] of RAW_CASES) {
    it(`${name} rejects an HTML 200`, async () => {
      mockHttp(() => ({ status: 200, headers: {}, body: '<html>home</html>' }));
      await expect(runAction({ action, propsValue })).rejects.toThrow('Permalinks');
    });
  }

  it('trash failure keeps status and code', async () => {
    mockHttp((req) => {
      if (req.method === HttpMethod.DELETE) {
        throw new HttpError({}, { status: 403, responseBody: { code: 'rest_cannot_delete', message: 'nope' } });
      }
      return { status: 200, headers: {}, body: { id: 7 } };
    });
    const error = await runAction({ action: updateWordPressPost, propsValue: { post: 7, title: 'x', status: 'trash' } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WordpressApiError);
    if (error instanceof WordpressApiError) {
      expect(error.status).toBe(403);
      expect(error.code).toBe('rest_cannot_delete');
      expect(error.message).toContain('were saved');
    }
  });
});

describe('dropdowns', () => {
  for (const key of TRY_KEYS) {
    it(`${key} returns disabled on error with the WordPress code`, async () => {
      mockHttp(() => {
        throw new HttpError({}, { status: 401, responseBody: { code: 'rest_not_logged_in', message: 'You are not logged in.' } });
      });
      const result = await optionsOf(wordpressCommon[key])({ auth });
      expect(result.disabled).toBe(true);
      expect(result.placeholder).toContain('rest_not_logged_in');
      expect(result.placeholder).toContain('401');
    });
  }

  for (const key of TRY_KEYS) {
    it(`${key} keeps paging full pages when the total header is missing`, async () => {
      const sent = mockHttp((req) => {
        const page = Number(req.queryParams?.['page']);
        const count = page < 3 ? 100 : 5;
        return { status: 200, headers: {}, body: Array.from({ length: count }, (_, i) => ({ id: page * 1000 + i, name: 'n', title: { rendered: 'n' } })) };
      });
      const result = await optionsOf(wordpressCommon[key])({ auth });
      expect(sent.length).toBe(3);
      expect(result.options.length).toBe(205);
      expect(result.placeholder).toBeUndefined();
    });

    it(`${key} notes the cap when the total header is not a number`, async () => {
      const sent = mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': 'abc' }, body: Array.from({ length: 100 }, (_, i) => ({ id: i, name: 'n', title: { rendered: 'n' } })) }));
      const result = await optionsOf(wordpressCommon[key])({ auth });
      expect(sent.length).toBe(20);
      expect(result.placeholder).toContain('from an earlier step');
    });

    it(`${key} rejects a non-array 200`, async () => {
      mockHttp(() => ({ status: 200, headers: {}, body: { not: 'a list' } }));
      const result = await optionsOf(wordpressCommon[key])({ auth });
      expect(result.disabled).toBe(true);
      expect(result.placeholder).toContain('non_json_response');
    });
  }

  it('authors keeps paging full pages when the total header is missing', async () => {
    const sent = mockHttp((req) => {
      const page = Number(req.queryParams?.['page']);
      return { status: 200, headers: {}, body: Array.from({ length: page < 2 ? 100 : 1 }, (_, i) => ({ id: page * 1000 + i, name: 'n' })) };
    });
    const result = await optionsOf(wordpressCommon.authors)({ auth });
    expect(sent.length).toBe(2);
    expect(result.options.length).toBe(101);
  });

  it('fetchAllPages rejects a non-array 200', async () => {
    mockHttp(() => ({ status: 200, headers: {}, body: { not: 'a list' } }));
    const result = await optionsOf(wordpressCommon.authors)({ auth });
    expect(result.disabled).toBe(true);
    expect(result.placeholder).toContain('non_json_response');
  });
});

const RAW_CASES: [string, { run: unknown }, Record<string, unknown>][] = [
  ['create post', createWordPressPost, { title: 't', content: 'c' }],
  ['create page', createWordPressPage, { title: 't', content: 'c' }],
  ['get post', getWordPressPost, { id: 1 }],
  ['update post', updateWordPressPost, { post: 1, title: 't' }],
];

const TRY_KEYS: ('tags' | 'categories' | 'featured_media')[] = ['tags', 'categories', 'featured_media'];

describe('round 3 preflight fixes', () => {
  it('accepts a subdirectory URL with and without a trailing slash', async () => {
    for (const website_url of [`${SITE}/blog`, `${SITE}/blog/`]) {
      const sent = mockHttp(() => ({ status: 200, headers: {}, body: [] }));
      expect((await validate({ auth: { ...props, website_url } })).valid).toBe(true);
      expect(sent[0].url.startsWith(`${SITE}/blog/wp-json/`)).toBe(true);
      vi.restoreAllMocks();
    }
  });

  it('a request on a subdirectory site builds /blog/wp-json', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: {}, body: { id: 5 } }));
    await runAction({ action: getWordPressPost, propsValue: { id: 5 }, authOverride: { ...auth, props: { ...props, website_url: `${SITE}/blog/` } } });
    expect(sent[0].url).toBe(`${SITE}/blog/wp-json/wp/v2/posts/5`);
  });

  it('adds no period when the message ends with a period and trailing space', async () => {
    mockHttp(() => {
      throw new HttpError({}, { status: 401, responseBody: { code: 'rest_not_logged_in', message: 'You are not logged in.  ' } });
    });
    const error = (await validate({ auth: props })).error ?? '';
    expect(error.endsWith('You are not logged in.')).toBe(true);
    expect(error).not.toContain('..');
  });

  const fullPage = (offset: number) => Array.from({ length: 100 }, (_, i) => ({ id: offset + i, name: `n${offset + i}`, title: { rendered: `t${offset + i}` }, source_url: 'x', media_type: 'image' }));
  const pastEnd = ({ req, pageSize }: { req: { queryParams?: Record<string, string> }; pageSize: number }) => {
    const page = Number(req.queryParams?.['page'] ?? '1');
    if (page === 1) return { status: 200, headers: {}, body: fullPage(0).slice(0, pageSize) };
    throw new HttpError({}, { status: 400, responseBody: { code: 'rest_post_invalid_page_number', message: 'The page number requested is larger than the number of pages available.' } });
  };

  for (const key of ['tags', 'categories', 'featured_media'] as const) {
    it(`${key}: exactly-full last page then 400 past-end keeps all options`, async () => {
      mockHttp((req) => pastEnd({ req, pageSize: 100 }));
      const result = await optionsOf(wordpressCommon[key])({ auth });
      expect(result.options.length).toBe(100);
      expect(result.placeholder).toBeUndefined();
      expect(result.disabled).not.toBe(true);
    });
  }

  it('post dropdown: exactly-full last page then 400 past-end keeps all options', async () => {
    mockHttp((req) => pastEnd({ req, pageSize: 50 }));
    const result = await optionsOf(wordpressCommon.post)({ auth });
    expect(result.options.length).toBe(50);
    expect(result.disabled).not.toBe(true);
  });

  it('other 400 on a later page still surfaces', async () => {
    mockHttp((req) => {
      if (req.queryParams?.['page'] === '1') return { status: 200, headers: {}, body: fullPage(0) };
      throw new HttpError({}, { status: 400, responseBody: { code: 'rest_other', message: 'bad' } });
    });
    const result = await optionsOf(wordpressCommon.tags)({ auth });
    expect(result.disabled).toBe(true);
    expect(result.placeholder).toContain('rest_other');
  });
});
