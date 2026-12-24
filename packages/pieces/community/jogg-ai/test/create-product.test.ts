import { httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { joggAi } from '../src/index';
import { aiCreateProduct } from '../src/lib/actions/ai/create-product';

function run({ props }: { props: Record<string, unknown> }): Promise<unknown> {
  const fn: unknown = aiCreateProduct.run;
  if (typeof fn !== 'function') throw new Error('not a function');
  return Promise.resolve(Reflect.apply(fn, aiCreateProduct, [{ auth: { secret_text: 'k' }, propsValue: props }]));
}

function mockOk() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
    status: 200,
    headers: {},
    body: { code: 0, msg: 'Success', data: { product_id: 'P1' } },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ai_create_product media', () => {
  it('is registered on the piece', () => {
    expect(Object.keys(joggAi.actions())).toContain('ai_create_product');
  });

  it('requires at least 3 media URLs without a product URL and does not call JoggAI', async () => {
    const spy = mockOk();
    await expect(
      run({ props: { name: 'Mug', media_urls: ['https://res-intl.jogg.ai/a.jpg', 'https://res-intl.jogg.ai/b.jpg'] } })
    ).rejects.toThrow('at least 3 media URLs; 2 given');
    expect(spy).not.toHaveBeenCalled();
  });

  it('maps video extensions to type 2 and others to type 1', async () => {
    const spy = mockOk();
    const out = await run({
      props: {
        name: 'Mug',
        media_urls: ['https://res-intl.jogg.ai/x/a.JPG', 'https://res-intl.jogg.ai/x/b.mp4', 'https://res-intl.jogg.ai/x/c.webm?sig=1'],
      },
    });
    expect(out).toEqual({ product_id: 'P1' });
    const body = spy.mock.calls[0][0].body;
    expect(body).toMatchObject({
      name: 'Mug',
      media: [
        { type: 1, name: 'a.JPG', url: 'https://res-intl.jogg.ai/x/a.JPG' },
        { type: 2, name: 'b.mp4' },
        { type: 2, name: 'c.webm' },
      ],
    });
  });

  it('rejects non-http media URLs', async () => {
    mockOk();
    await expect(
      run({ props: { name: 'Mug', media_urls: ['ftp://h/a.jpg', 'https://h/b.jpg', 'https://h/c.jpg'] } })
    ).rejects.toThrow('Media URL 1 must start with http:// or https://.');
    await expect(
      run({ props: { name: 'Mug', media_urls: ['not a url', 'https://h/b.jpg', 'https://h/c.jpg'] } })
    ).rejects.toThrow('Media URL 1 is not a valid URL.');
  });

  it('allows a product URL without media', async () => {
    const spy = mockOk();
    await run({ props: { url: 'https://shop.example/p' } });
    expect(spy.mock.calls[0][0].body).toEqual({ url: 'https://shop.example/p' });
  });

  it('explains the JoggAI-hosted media requirement on 10400 media.url errors', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { code: 10400, msg: 'The media.url is not a valid URL' },
    });
    await expect(
      run({ props: { name: 'Mug', media_urls: ['https://upload.wikimedia.org/a.jpg', 'https://h/b.jpg', 'https://h/c.jpg'] } })
    ).rejects.toThrow('upload the files with Upload Media first');
  });

  it('takes media given as objects or as one nested list', async () => {
    const spy = mockOk();
    await run({
      props: {
        url: 'https://shop.example/p',
        media_urls: [{ url: 'https://h/a.jpg' }, { asset_id: 'https://h/b.mp4', sign_url: 'https://h/put' }, null, ' '],
      },
    });
    await run({ props: { name: 'Mug', media_urls: [['https://h/a.jpg', 'https://h/b.jpg', 'https://h/c.jpg']] } });
    expect(spy.mock.calls[0][0].body).toMatchObject({
      media: [{ url: 'https://h/a.jpg', type: 1 }, { url: 'https://h/b.mp4', type: 2 }],
    });
    expect(spy.mock.calls[1][0].body).toHaveProperty('media.length', 3);
  });

  it('refuses a media item without a URL instead of dropping it', async () => {
    const spy = mockOk();
    for (const item of [{ name: 'x' }, { url: '', asset_id: ' ' }, 5, true]) {
      await expect(run({ props: { url: 'https://shop.example/p', media_urls: ['https://h/a.jpg', item] } })).rejects.toThrow(
        'Media URL 2 must be a URL text.'
      );
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('keeps the type and name of a media object and uses asset_id when url is blank', async () => {
    const spy = mockOk();
    await run({ props: { url: 'https://s/p', media_urls: [{ type: 2, name: 'Demo', url: 'https://h/raw' }, { url: '', asset_id: 'https://h/b.jpg' }] } });
    expect(spy.mock.calls[0][0].body).toMatchObject({
      media: [{ type: 2, name: 'Demo', url: 'https://h/raw' }, { type: 1, name: 'b.jpg', url: 'https://h/b.jpg' }],
    });
  });

  it('reads the media type as a word and keeps the description', async () => {
    const spy = mockOk();
    await run({ props: { url: 'https://s/p', media_urls: [{ type: 'Video', description: 'Demo', url: 'https://h/raw' }] } });
    expect(spy.mock.calls[0][0].body).toMatchObject({ media: [{ type: 2, description: 'Demo', url: 'https://h/raw' }] });
  });

  it('reads a MIME type and a given file name, and refuses an unknown type', async () => {
    const spy = mockOk();
    await run({ props: { url: 'https://s/p', media_urls: [{ type: 'video/mp4', url: 'https://h/raw' }, { name: 'clip.mp4', url: 'https://h/raw' }] } });
    expect(spy.mock.calls[0][0].body).toMatchObject({ media: [{ type: 2 }, { type: 2, name: 'clip.mp4' }] });
    await expect(run({ props: { url: 'https://s/p', media_urls: [{ type: 'audio', url: 'https://h/raw' }] } })).rejects.toThrow('type other than image or video');
  });

  it('decodes the media name and keeps a name that cannot be decoded', async () => {
    const spy = mockOk();
    await run({ props: { url: 'https://s/p', media_urls: ['https://h/my%20mug.jpg', 'https://h/50%.jpg'] } });
    expect(spy.mock.calls[0][0].body).toMatchObject({ media: [{ name: 'my mug.jpg' }, { name: '50%.jpg' }] });
  });

  it('gives JoggAI longer to crawl a product page', async () => {
    const spy = mockOk();
    await run({ props: { url: 'https://s/p' } });
    expect(spy.mock.calls[0][0].timeout).toBe(180000);
  });

  it('fails when JoggAI returns no product_id', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { code: 0, msg: 'Success', data: null } });
    await expect(run({ props: { url: 'https://s/p' } })).rejects.toThrow('returned no product_id');
  });
});
