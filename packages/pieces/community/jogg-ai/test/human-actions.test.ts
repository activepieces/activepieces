import { HttpError, HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { joggAi, joggAiAuth } from '../src/index';
import { joggAiDropdowns } from '../src/lib/common/dropdowns';

function run({ name, props }: { name: string; props: Record<string, unknown> }): Promise<unknown> {
  const action = joggAi.actions()[name];
  const fn: unknown = action.run;
  if (typeof fn !== 'function') throw new Error('not a function');
  return Promise.resolve(Reflect.apply(fn, action, [{ auth: { secret_text: 'k' }, propsValue: props }]));
}

function mockVendor(answer: (request: { path: string; page: number }) => unknown) {
  return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => ({
    status: 200,
    headers: {},
    body: answer({ path: new URL(request.url).pathname, page: Number(request.queryParams?.['page'] ?? 1) }),
  }));
}

const ok = (data: unknown) => ({ code: 0, msg: 'Success', data });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('flow builder actions', () => {
  it.each([
    [
      'createAvatarVideo',
      { screen_style: 1, avatar_id: 81, avatar_type: 0, voice_id: 'v', script: 'Hi', aspect_ratio: 0, caption: true },
      HttpMethod.POST,
      '/v1/create_video_from_talking_avatar',
      { screen_style: 1, avatar_id: 81, avatar_type: 0, voice_id: 'v', script: 'Hi', aspect_ratio: 0, caption: true },
    ],
    [
      'createVideoFromTemplate',
      { template_type: 'user', template_id: 5, lang: 'english', variables: [{ type: 'text', name: 't', content: 'Hi' }], caption: true },
      HttpMethod.POST,
      '/v1/create_video_with_template',
      { template_type: 'user', template_id: 5, lang: 'english', variables: [{ type: 'text', name: 't', properties: { content: 'Hi' } }], caption: true },
    ],
    ['createProductFromUrl', { url: 'https://s/p' }, HttpMethod.POST, '/v1/product', { url: 'https://s/p' }],
    [
      'createProductFromProductInfo',
      { name: 'Mug', media: [{ type: 1, name: 'a', url: 'https://h/a.jpg' }] },
      HttpMethod.POST,
      '/v1/product',
      { name: 'Mug', media: [{ type: 1, name: 'a', url: 'https://h/a.jpg' }] },
    ],
    ['updateProductInfo', { product_id: 'p', name: 'Cup' }, HttpMethod.PUT, '/v1/product', { product_id: 'p', name: 'Cup' }],
    [
      'createAiAvatarPhoto',
      { age: 'Adult', aspect_ratio: 0, avatar_style: 'Social', gender: 'Female', model: 'modern' },
      HttpMethod.POST,
      '/v1/photo_avatar/photo/generate',
      { age: 'Adult', aspect_ratio: 0, avatar_style: 'Social', gender: 'Female', model: 'modern' },
    ],
    ['getGeneratedVideo', { project_id: 'vd_1' }, HttpMethod.GET, '/v1/project', undefined],
  ])('%s sends the v1 request and returns the whole answer', async (name, props, method, path, body) => {
    const spy = mockVendor(() => ok({ id: 'x' }));
    expect(await run({ name, props })).toEqual(ok({ id: 'x' }));
    const request = spy.mock.calls[0][0];
    expect([request.method, new URL(request.url).pathname]).toEqual([method, path]);
    expect(request.body).toEqual(body);
  });
});

it('leaves an empty optional avatar out of a template video', async () => {
  const spy = mockVendor(() => ok({}));
  await run({ name: 'createVideoFromTemplate', props: { template_type: 'user', template_id: 5, lang: 'english', avatar_id: '' } });
  expect(spy.mock.calls[0][0].body).not.toHaveProperty('avatar_id');
});

it('takes a template id given as text and leaves out a blank avatar type', async () => {
  const spy = mockVendor(() => ok({}));
  await run({ name: 'createVideoFromTemplate', props: { template_type: 'user', template_id: '2400', lang: 'english', avatar_type: '' } });
  expect(spy.mock.calls[0][0].body).toMatchObject({ template_id: 2400 });
  expect(spy.mock.calls[0][0].body).not.toHaveProperty('avatar_type');
});

it('sends avatar ids given as text as numbers and leaves out a blank aspect ratio', async () => {
  const spy = mockVendor(() => ok({}));
  await run({ name: 'createAvatarVideo', props: { screen_style: 1, avatar_id: '81', avatar_type: 0, voice_id: 'v', script: 'Hi', aspect_ratio: '' } });
  await run({ name: 'createVideoFromTemplate', props: { template_type: 'user', template_id: 5, lang: 'english', avatar_id: '81' } });
  expect(spy.mock.calls.map(([request]) => request.body)).toMatchObject([{ avatar_id: 81 }, { avatar_id: 81 }]);
  expect(spy.mock.calls[0][0].body).not.toHaveProperty('aspect_ratio');
});

it.each(['createProductFromUrl', 'createProductFromProductInfo'])('%s gives JoggAI longer to crawl a page', async (name) => {
  const spy = mockVendor(() => ok({}));
  await run({ name, props: { url: 'https://s/p' } });
  expect(spy.mock.calls[0][0].timeout).toBe(180000);
});

it.each(['createAvatarVideo', 'createVideoFromTemplate'])('%s lists your own avatars when the type is the text 1', async (name) => {
  const spy = mockVendor(() => ok({ avatars: [] }));
  const prop: { options?: unknown } = joggAi.actions()[name].props['avatar_id'];
  if (typeof prop.options !== 'function') throw new Error('not a dropdown');
  await prop.options({ auth: { secret_text: 'k' }, avatar_type: '1' }, {});
  expect(new URL(spy.mock.calls[0][0].url).pathname).toBe('/v1/avatars/custom');
});

describe('connection check', () => {
  const validate = async () => {
    const fn: unknown = joggAiAuth.validate;
    if (typeof fn !== 'function') throw new Error('not a function');
    return Reflect.apply(fn, joggAiAuth, [{ auth: 'k' }]);
  };

  it('accepts a working key, refuses a wrong one and reports other failures', async () => {
    mockVendor(() => ok({ remaining_quota: 0 }));
    expect(await validate()).toEqual({ valid: true });
    mockVendor(() => ({ code: 10105, msg: 'Invalid API key' }));
    expect(await validate()).toEqual({ valid: false, error: 'Invalid JoggAI API key.' });
    mockVendor(() => ({ code: 50000, msg: 'System error' }));
    expect(await validate()).toMatchObject({ valid: false, error: expect.stringContaining('System error') });
  });
});

describe('dropdowns', () => {
  it('lists every library voice after the custom ones, without repeats', async () => {
    mockVendor(({ path, page }) =>
      path.endsWith('/custom')
        ? ok({ voices: [{ voice_id: 'c1', name: 'Mine' }] })
        : ok({ has_more: page < 3, voices: ([[1, 2], [3, 4], [4, 5]][page - 1] ?? []).map((id) => ({ voice_id: `p${id}`, name: `P${id}`, language: 'English' })) })
    );
    const out = await joggAiDropdowns.voices({ apiKey: 'k' });
    expect(out.options.map((option) => option.value)).toEqual(['c1', 'p1', 'p2', 'p3', 'p4', 'p5']);
    expect(out.options[1].label).toBe('P1 (English)');
    expect(out.placeholder).toBeUndefined();
  });

  it('says so when the voice list is cut, and loads one page when that is all', async () => {
    const endless = mockVendor(({ path, page }) =>
      path.endsWith('/custom') ? ok({ voices: [] }) : ok({ has_more: true, voices: [{ voice_id: `p${page}` }] })
    );
    expect(await joggAiDropdowns.voices({ apiKey: 'k' })).toMatchObject({ disabled: false, placeholder: 'Showing 10 voices, JoggAI has more' });
    expect(endless).toHaveBeenCalledTimes(11);
    endless.mockRestore();
    const single = mockVendor(() => ok({ has_more: false, voices: [{ voice_id: 'p1' }] }));
    expect((await joggAiDropdowns.voices({ apiKey: 'k' })).placeholder).toBeUndefined();
    expect(single).toHaveBeenCalledTimes(2);
  });

  it('loads later voice pages from the total when has_more is missing', async () => {
    mockVendor(({ path, page }) => (path.endsWith('/custom') ? ok({ voices: [] }) : ok({ total: 2, voices: page < 3 ? [{ voice_id: `p${page}` }] : [] })));
    const out = await joggAiDropdowns.voices({ apiKey: 'k' });
    expect(out.options.map((option) => option.value)).toEqual(['p1', 'p2']);
    expect(out.placeholder).toBeUndefined();
  });

  it('asks only for the voice pages the total calls for', async () => {
    const page = (size: number) => Array.from({ length: size }, () => ({ voice_id: Math.random().toString() }));
    const spy = mockVendor(({ path, page: number }) => (path.endsWith('/custom') ? ok({ voices: [] }) : ok({ total: 150, voices: page(number === 1 ? 100 : 50) })));
    const out = await joggAiDropdowns.voices({ apiKey: 'k' });
    expect([out.options.length, out.placeholder]).toEqual([150, undefined]);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it('names a later voice page that failed and keeps the others', async () => {
    mockVendor(({ path, page }) => {
      if (path.endsWith('/custom')) return ok({ voices: [] });
      return page === 2 ? { code: 50000, msg: 'System error' } : ok({ has_more: page < 3, voices: [{ voice_id: `p${page}` }] });
    });
    const out = await joggAiDropdowns.voices({ apiKey: 'k' });
    expect(out.placeholder).toContain('list voices failed (50000)');
    expect(out.options.map((option) => option.value)).toContain('p3');
  });

  it('says so when short pages end before the total', async () => {
    mockVendor(({ path, page }) =>
      path.endsWith('/custom')
        ? ok({ voices: [] })
        : ok({ total: 600, voices: Array.from({ length: 50 }, (_, index) => ({ voice_id: `p${page}_${index}` })) })
    );
    expect((await joggAiDropdowns.voices({ apiKey: 'k' })).placeholder).toBe('Showing 500 voices, JoggAI has more');
  });

  it('tries a failed voice page once more', async () => {
    const failed: number[] = [];
    mockVendor(({ path, page }) => {
      if (path.endsWith('/custom')) return ok({ voices: [] });
      if (page === 2 && failed.length === 0) {
        failed.push(page);
        return { code: 50000, msg: 'System error' };
      }
      return ok({ has_more: page < 3, voices: [{ voice_id: `p${page}` }] });
    });
    const out = await joggAiDropdowns.voices({ apiKey: 'k' });
    expect([out.options.length, out.placeholder]).toEqual([10, undefined]);
  });

  it('says so when an avatar list is cut', async () => {
    mockVendor(() => ok({ total: 9, avatars: [{ avatar_id: 1, name: 'A' }] }));
    expect((await joggAiDropdowns.avatars({ apiKey: 'k', isCustom: true })).placeholder).toBe('Showing 1 avatars, JoggAI has more');
  });

  it('says so when JoggAI holds more custom voices than it returned', async () => {
    mockVendor(({ path }) => (path.endsWith('/custom') ? ok({ total: 30, voices: [{ voice_id: 'c1' }] }) : ok({ voices: [] })));
    expect((await joggAiDropdowns.voices({ apiKey: 'k' })).placeholder).toBe('Showing 1 voice, JoggAI has more');
  });

  it('shows the id of an avatar or template without a name', async () => {
    mockVendor(() => ok({ avatars: [{ avatar_id: 1, name: '' }], templates: [{ id: 2, name: ' ' }] }));
    expect((await joggAiDropdowns.avatars({ apiKey: 'k', isCustom: true })).options).toEqual([{ label: '1', value: 1 }]);
    expect((await joggAiDropdowns.templates({ apiKey: 'k', isCustom: true })).options).toEqual([{ label: '2', value: 2 }]);
  });

  it('does not show a status on library avatars', async () => {
    mockVendor(() => ok({ avatars: [{ avatar_id: 1, name: 'Zoe', status: 0 }] }));
    expect((await joggAiDropdowns.avatars({ apiKey: 'k', isCustom: false })).options).toEqual([{ label: 'Zoe', value: 1 }]);
  });

  it('keeps the voices that loaded and says why the others did not', async () => {
    mockVendor(({ path }) => (path.endsWith('/custom') ? { code: 50000, msg: 'System error' } : ok({ voices: [{ voice_id: 'p1' }] })));
    const partial = await joggAiDropdowns.voices({ apiKey: 'k' });
    expect(partial).toMatchObject({ disabled: false, options: [{ value: 'p1' }] });
    expect(partial.placeholder).toContain('list custom voices failed');
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 503, responseBody: { message: 'Maintenance' } }));
    expect(await joggAiDropdowns.voices({ apiKey: 'k' })).toMatchObject({ disabled: true, placeholder: expect.stringContaining('Maintenance') });
  });

  it('labels a failed avatar and explains an empty or failed list', async () => {
    mockVendor(() => ok({ avatars: [{ avatar_id: 1, name: 'A', status: 1 }, { avatar_id: 2, name: 'B', status: 2 }, { avatar_id: 3, name: 'C' }] }));
    expect((await joggAiDropdowns.avatars({ apiKey: 'k', isCustom: true })).options.map((option) => option.label)).toEqual(['A (Ready)', 'B (Failed)', 'C']);
    mockVendor(() => ok({ templates: [] }));
    expect((await joggAiDropdowns.templates({ apiKey: 'k', isCustom: true })).placeholder).toContain('Create one in JoggAI first');
    expect((await joggAiDropdowns.templates({ apiKey: 'k', isCustom: false })).placeholder).toBe('No templates found in the JoggAI library');
    mockVendor(() => ({ code: 18025, msg: 'No permission' }));
    expect(await joggAiDropdowns.templates({ apiKey: 'k', isCustom: true })).toMatchObject({ disabled: true, placeholder: expect.stringContaining('No permission') });
  });
});
