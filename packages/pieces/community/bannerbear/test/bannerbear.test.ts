import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HttpError,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import {
  AppConnectionType,
  AppConnectionValueForAuthProperty,
} from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { bannerbearAuth } from '../src/lib/auth';
import { createImageFromJsonAction } from '../src/lib/actions/create-image-from-json';
import { bannerbearCreateImageAction } from '../src/lib/actions/create-image';
import { bannerbearCustomApiCall } from '../src/lib/actions/custom-api-call';

const V2 = 'https://api.bannerbear.com/v2';
const V5 = 'https://api.bannerbear.com/v5';

const authFor = (key: string): AppConnectionValueForAuthProperty<typeof bannerbearAuth> => ({
  type: AppConnectionType.SECRET_TEXT,
  secret_text: key,
});

const mockHttp = (respond: (request: HttpRequest) => unknown) =>
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    const body = respond(request);
    if (body instanceof Error) {
      throw body;
    }
    return { status: 200, headers: {}, body };
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Custom API Call', () => {
  const call = ({ url, key = 'test-token', ...rest }: { url: string; key?: string; [prop: string]: unknown }) =>
    bannerbearCustomApiCall.run({
      ...createMockActionContext({
        propsValue: { method: HttpMethod.GET, url: { url }, ...rest },
      }),
      auth: authFor(key),
    });

  it.each([
    ['/images', 'test-token', `${V2}/images`],
    ['images', 'bb_ak_v5_x', `${V5}/images`],
    [`${V2}/images`, 'test-token', `${V2}/images`],
    ['https://sync.api.bannerbear.com/v2/images', 'test-token', 'https://sync.api.bannerbear.com/v2/images'],
  ])('sends the API key for %s with key %s', async (url, key, expected) => {
    const spy = mockHttp(() => ({}));
    await call({ url, key });
    expect(spy.mock.calls[0][0]).toMatchObject({
      url: expected,
      headers: { Authorization: `Bearer ${key}` },
    });
  });

  it.each([
    'https://evilbannerbear.com/images',
    'https://api.bannerbear.com.evil.example.com/images',
    'http://files.example.com/a.png',
    'https://user:pass@files.example.com/a.png',
  ])('calls %s without the API key', async (url) => {
    const spy = mockHttp(() => 'file');
    await call({ url });
    expect(spy.mock.calls[0][0].url).toBe(url);
    expect(JSON.stringify(spy.mock.calls[0][0])).not.toContain('test-token');
  });

  it.each([
    'http://api.bannerbear.com/v2/images',
    'https://api.bannerbear.com:8443/v2/images',
    'https://a:b@api.bannerbear.com/v2/images',
    '//evil.example.com/x',
    'ftp://files.example.com/x',
  ])('refuses %s and follows Return Error as Output', async (url) => {
    const spy = mockHttp(() => ({}));
    await expect(call({ url })).rejects.toThrow('Use a path such as /images');
    expect(await call({ url, failsafe: true })).toMatchObject({
      response: { status: 0, body: expect.stringContaining('Use a path such as /images') },
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('passes number lists, headers and a text body through unchanged', async () => {
    const spy = mockHttp(() => ({}));
    await call({
      url: '/images',
      method: HttpMethod.POST,
      queryParams: { ids: [1, 2] },
      headers: { 'X-Test': 'a' },
      body_type: 'raw',
      body: { data: 'plain text' },
    });
    expect(spy.mock.calls[0][0]).toMatchObject({
      queryParams: { ids: [1, 2] },
      headers: { 'X-Test': 'a' },
      body: 'plain text',
    });
  });

  it('declares no output schema, so headers and the error output stay visible', () => {
    expect(bannerbearCustomApiCall.outputSchema).toBeUndefined();
  });
});

describe('image actions with a V5 key', () => {
  const template = {
    uid: 'tpl',
    config: {
      objects: [
        { name: 'title', type: 'text' },
        { name: 'stars', type: 'rating' },
        { name: 'code', type: 'qr_code' },
      ],
    },
  };
  const image = { uid: 'img', status: 'completed' };
  const respond = (request: HttpRequest) =>
    request.method === HttpMethod.GET ? template : image;

  const runJson = ({ modifications, key = 'bb_ak_v5_x' }: { modifications: Record<string, unknown>[]; key?: string }) =>
    createImageFromJsonAction.run({
      ...createMockActionContext<typeof createImageFromJsonAction.props>({
        propsValue: {
          template_uid: 'tpl',
          modifications,
          transparent: undefined,
          render_pdf: undefined,
          metadata: undefined,
          wait_for_completion: false,
        },
      }),
      auth: authFor(key),
    });

  it('Create Image from JSON sends color under the name of the layer type', async () => {
    const spy = mockHttp(respond);
    await runJson({
      modifications: [
        { name: 'stars', color: '#F00' },
        { name: 'code', color: '#0F0' },
        { name: 'title', color: '#00F' },
      ],
    });
    expect(spy.mock.calls[0][0].url).toBe(`${V5}/image_templates/tpl`);
    expect(spy.mock.calls[1][0]).toMatchObject({
      method: HttpMethod.POST,
      url: `${V5}/images`,
      body: {
        modifications: {
          objects: [
            { name: 'stars', 'rating-color': '#F00' },
            { name: 'code', 'qr-color': '#0F0' },
            { name: 'title', color: '#00F' },
          ],
        },
      },
    });
  });

  it('Create Image converts the color saved for a layer', async () => {
    const spy = mockHttp(respond);
    await bannerbearCreateImageAction.run({
      ...createMockActionContext<typeof bannerbearCreateImageAction.props>({
        propsValue: {
          template: 'tpl',
          template_version: undefined,
          layers_note: undefined,
          modifications: { 'stars::color': '#F00', 'stars::hide': false },
          transparent: undefined,
          render_pdf: undefined,
          metadata: undefined,
          wait_for_completion: false,
        },
      }),
      auth: authFor('bb_ak_v5_x'),
    });
    expect(spy.mock.calls[1][0].body).toMatchObject({
      modifications: { objects: [{ name: 'stars', 'rating-color': '#F00', hidden: false }] },
    });
  });

  it.each([
    ['a V2 key', 'test-token', [{ name: 'stars', color: '#F00' }]],
    ['only text layers', 'bb_ak_v5_x', [{ name: 'title', text: 'Hi', color: '#F00' }]],
    ['no type-dependent field', 'bb_ak_v5_x', [{ name: 'stars', rating: 50, disable_smart_crop: false }]],
  ])('does not read the template with %s', async (_label, key, modifications) => {
    const spy = mockHttp(respond);
    await runJson({ modifications, key });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].method).toBe(HttpMethod.POST);
  });

  it('still renders with the old field names when the template cannot be read', async () => {
    const spy = mockHttp((request) =>
      request.method === HttpMethod.GET
        ? new HttpError({}, { status: 503, responseBody: {} })
        : image
    );
    await runJson({ modifications: [{ name: 'stars', color: '#F00' }] });
    expect(spy.mock.calls[1][0].body).toMatchObject({
      modifications: { objects: [{ name: 'stars', color: '#F00' }] },
    });
  });
});
