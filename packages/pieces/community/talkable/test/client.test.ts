import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableClient } from '../src/lib/common/client';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  fetchMock.mockImplementation(async () => new Response('{"ok":true}', { status: 200 }));
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('talkableClient.request', () => {
  it('encodes each path segment once and returns the response body', async () => {
    const output = await talkableClient.request({ auth, method: HttpMethod.GET, path: ['people', 'a+b/c?d#e%20@x.com', 'rewards'] });

    expect(fetchMock.mock.calls[0][0]).toBe('https://www.talkable.com/api/v2/people/a%2Bb%2Fc%3Fd%23e%2520%40x.com/rewards');
    expect(output).toEqual({ ok: true });
  });

  it.each(['', '  ', '.', '..'])('rejects the path segment "%s" before any request', async (segment) => {
    await expect(
      talkableClient.request({ auth, method: HttpMethod.GET, path: ['people', segment] })
    ).rejects.toThrow('is not a valid email, code or number');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('drops undefined and empty query values and keeps zero and false', async () => {
    await talkableClient.request({
      auth,
      method: HttpMethod.GET,
      path: ['campaigns'],
      query: { site_slug: 'my-site', page: 0, active: false, status: '', tag: undefined },
    });

    expect(fetchMock.mock.calls[0][0]).toBe('https://www.talkable.com/api/v2/campaigns?site_slug=my-site&page=0&active=false');
  });

  it('sends the key as a bearer token and the body as JSON', async () => {
    await talkableClient.request({ auth, method: HttpMethod.PUT, path: ['people', 'a'], body: { data: { first_name: '' } } });

    const init = fetchMock.mock.calls[0][1];
    expect(init.method).toBe('PUT');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer key-1', 'Content-Type': 'application/json' });
    expect(init.body).toBe('{"data":{"first_name":""}}');
  });

  it('keeps the request body out of an error', async () => {
    fetchMock.mockImplementation(async () => new Response('{"ok":false,"error_message":"No person found"}', { status: 400 }));

    const error = await talkableClient
      .request({ auth, method: HttpMethod.PUT, path: ['people', 'a'], body: { phone_number: '+12025551111' } })
      .catch((caught: unknown) => caught);

    expect(String(error)).toContain('No person found');
    expect(String(error)).not.toContain('+12025551111');
  });
});

const auth = { api_key: 'key-1' };
