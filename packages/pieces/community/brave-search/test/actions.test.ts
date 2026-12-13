import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, AppConnectionValueForAuthProperty, InputPropertyMap, StaticPropsValue } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { braveSearch } from '../src';
import { braveSearchAuth } from '../src/lib/auth';
import { aiSearchWebAction } from '../src/lib/actions/ai-search-web';
import { braveWebSearchAction } from '../src/lib/actions/web-search';
import { searchNewsAction } from '../src/lib/actions/search-news';
import { searchImagesAction } from '../src/lib/actions/search-images';
import { searchVideosAction } from '../src/lib/actions/search-videos';
import { getLlmContextAction } from '../src/lib/actions/get-llm-context';

const auth: AppConnectionValueForAuthProperty<typeof braveSearchAuth> = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'test-key',
};

afterEach(() => {
  vi.restoreAllMocks();
});

function context<Props extends InputPropertyMap>({ propsValue }: { propsValue: StaticPropsValue<Props> }) {
  return { ...createMockActionContext<Props>({ propsValue }), auth };
}

function mockBrave() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
}

function lastRequest(spy: ReturnType<typeof mockBrave>) {
  return spy.mock.calls[spy.mock.calls.length - 1][0];
}

describe('piece', () => {
  it('registers every search action', () => {
    expect(Object.keys(braveSearch.actions()).sort()).toEqual(
      ['ai_search_web', 'custom_api_call', 'get_llm_context', 'search_images', 'search_news', 'search_videos', 'web_search'].sort(),
    );
  });
});

describe('connection check', () => {
  function validate(auth: string) {
    const validator = braveSearchAuth.validate;
    if (!validator) {
      throw new Error('braveSearchAuth has no validate');
    }
    return validator({ auth, server: { apiUrl: 'http://localhost:3000/', publicUrl: 'http://localhost:4200/', mintOidcToken: async () => '' } });
  }
  function rejectWith({ status, body }: { status: number; body: unknown }) {
    return vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status, responseBody: body }));
  }

  it('accepts a key Brave answers', async () => {
    const spy = mockBrave();
    await expect(validate('good-key')).resolves.toEqual({ valid: true });
    expect(lastRequest(spy)).toMatchObject({ method: HttpMethod.GET, url: 'https://api.search.brave.com/res/v1/web/search', queryParams: { q: 'test', count: '1' } });
  });

  it("rejects Brave's 422 invalid subscription token with the key message", async () => {
    rejectWith({ status: 422, body: { error: { code: 'SUBSCRIPTION_TOKEN_INVALID', detail: 'The provided subscription token is invalid.', meta: { component: 'authentication' } } } });
    await expect(validate('bad-key')).resolves.toEqual({ valid: false, error: expect.stringMatching(/^Invalid Brave Search API key/) });
  });

  it('rejects a 401 with the key message', async () => {
    rejectWith({ status: 401, body: {} });
    await expect(validate('bad-key')).resolves.toEqual({ valid: false, error: expect.stringMatching(/^Invalid Brave Search API key/) });
  });

  it('accepts a valid key that is only rate limited or out of credit', async () => {
    rejectWith({ status: 429, body: { error: { detail: 'Request rate limit exceeded for plan.' } } });
    await expect(validate('good-key')).resolves.toEqual({ valid: true });
  });

  it('reports other failures with their message', async () => {
    rejectWith({ status: 500, body: 'oops' });
    await expect(validate('good-key')).resolves.toEqual({ valid: false, error: expect.stringMatching(/Brave returned status 500/) });
  });
});

describe('action requests', () => {
  it('Search the Web sends GET /web/search with result_filter, moderate safesearch and no extra_snippets by default', async () => {
    const spy = mockBrave();
    await aiSearchWebAction.run(context<typeof aiSearchWebAction.props>({ propsValue: { query: 'cats', extra_snippets: false } }));
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('https://api.search.brave.com/res/v1/web/search');
    expect(request.queryParams).toMatchObject({ q: 'cats', result_filter: 'web,query', safesearch: 'moderate' });
    expect(request.queryParams).not.toHaveProperty('extra_snippets');
  });

  it('Search the Web sends extra_snippets only when it is on', async () => {
    const spy = mockBrave();
    await aiSearchWebAction.run(context<typeof aiSearchWebAction.props>({ propsValue: { query: 'cats', extra_snippets: true } }));
    expect(lastRequest(spy).queryParams).toMatchObject({ extra_snippets: 'true' });
  });

  it('Web Search sends GET /web/search with the count and filters', async () => {
    const spy = mockBrave();
    await braveWebSearchAction.run(
      context<typeof braveWebSearchAction.props>({ propsValue: { query: 'cats', count: 5, offset: 1, country: 'DE', freshness: 'pw' } }),
    );
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('https://api.search.brave.com/res/v1/web/search');
    expect(request.queryParams).toMatchObject({ q: 'cats', count: '5', offset: '1', country: 'DE', freshness: 'pw' });
  });

  it('Web Search clamps an out-of-range count and leaves empty count and safe search to Brave, like 0.2.x', async () => {
    const spy = mockBrave();
    await braveWebSearchAction.run(context<typeof braveWebSearchAction.props>({ propsValue: { query: 'cats', count: 25 } }));
    expect(lastRequest(spy).queryParams).toMatchObject({ q: 'cats', count: '20' });
    await braveWebSearchAction.run(context<typeof braveWebSearchAction.props>({ propsValue: { query: 'cats', count: 7.5 } }));
    expect(lastRequest(spy).queryParams).toMatchObject({ count: '8' });
    await braveWebSearchAction.run(context<typeof braveWebSearchAction.props>({ propsValue: { query: 'cats' } }));
    expect(lastRequest(spy).queryParams).toEqual({ q: 'cats' });
  });

  it('Search News sends GET /news/search with strict safesearch by default', async () => {
    const spy = mockBrave();
    await searchNewsAction.run(context<typeof searchNewsAction.props>({ propsValue: { query: 'ai' } }));
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('https://api.search.brave.com/res/v1/news/search');
    expect(request.queryParams).toMatchObject({ q: 'ai', safesearch: 'strict' });
  });

  it('Search Images sends GET /images/search with strict safesearch and no offset', async () => {
    const spy = mockBrave();
    await searchImagesAction.run(context<typeof searchImagesAction.props>({ propsValue: { query: 'lake', count: 5 } }));
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('https://api.search.brave.com/res/v1/images/search');
    expect(request.queryParams).toMatchObject({ q: 'lake', count: '5', safesearch: 'strict' });
    expect(request.queryParams).not.toHaveProperty('offset');
  });

  it('Search Images rejects moderate safesearch before calling Brave', async () => {
    const spy = mockBrave();
    await expect(
      searchImagesAction.run(context<typeof searchImagesAction.props>({ propsValue: { query: 'lake', safesearch: 'moderate' } })),
    ).rejects.toThrow(/off, strict/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('Search Videos sends GET /videos/search with moderate safesearch by default', async () => {
    const spy = mockBrave();
    await searchVideosAction.run(context<typeof searchVideosAction.props>({ propsValue: { query: 'tutorial' } }));
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('https://api.search.brave.com/res/v1/videos/search');
    expect(request.queryParams).toMatchObject({ q: 'tutorial', safesearch: 'moderate' });
  });

  it('Get LLM Context sends GET /llm/context with the token and URL limits', async () => {
    const spy = mockBrave();
    await getLlmContextAction.run(
      context<typeof getLlmContextAction.props>({
        propsValue: {
          query: 'webhooks',
          maximum_number_of_urls: 3,
          maximum_number_of_tokens: 1024,
          maximum_number_of_tokens_per_url: 512,
          context_threshold_mode: 'strict',
        },
      }),
    );
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('https://api.search.brave.com/res/v1/llm/context');
    expect(request.queryParams).toMatchObject({
      q: 'webhooks',
      maximum_number_of_urls: '3',
      maximum_number_of_tokens: '1024',
      maximum_number_of_tokens_per_url: '512',
      context_threshold_mode: 'strict',
    });
  });

  it('Get LLM Context rejects a token limit below 1024 before calling Brave', async () => {
    const spy = mockBrave();
    await expect(
      getLlmContextAction.run(context<typeof getLlmContextAction.props>({ propsValue: { query: 'webhooks', maximum_number_of_tokens: 100 } })),
    ).rejects.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });
});
