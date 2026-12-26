import { afterEach, describe, expect, it, vi } from 'vitest';
import { switchy } from '../src';
import { createLinkAction } from '../src/lib/actions/create-link';
import { findLinksAction } from '../src/lib/actions/find-links';
import { updateLinkAction } from '../src/lib/actions/update-link';
import { switchyAuth } from '../src/lib/auth';
import { newLinkTrigger } from '../src/lib/triggers/new-link';
import { call, makeContext, makeStore, stubApi, TOKEN } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const CREATED = { status: 201, body: { id: 'spring', domain: 'go.acme.com', url: 'https://acme.com/sale', title: 'Spring sale' } };
const MINIMAL = { url: 'https://acme.com/sale', domain: 'go.acme.com' };
const LINK = {
  id: 'spring',
  domain: 'go.acme.com',
  uniq: 42,
  url: 'https://acme.com/sale',
  title: 'Spring sale',
  name: 'Newsletter link',
  description: null,
  image: 'https://acme.com/cover.jpg',
  note: 'For the newsletter',
  tags: ['sale', 'spring'],
  folderId: 10313,
  clicks: 7,
  createdDate: '2026-12-08T10:00:00+00:00',
  masking: false,
  showGDPR: true,
};
const ROW = {
  short_url: 'https://go.acme.com/spring',
  domain: 'go.acme.com',
  slug: 'spring',
  uniq: 42,
  url: 'https://acme.com/sale',
  title: 'Spring sale',
  name: 'Newsletter link',
  description: null,
  image: 'https://acme.com/cover.jpg',
  note: 'For the newsletter',
  tags: 'sale, spring',
  folder_id: 10313,
  clicks: 7,
  created_date: '2026-12-08T10:00:00+00:00',
  masking: false,
  show_gdpr: true,
};
const COLUMNS = 'id domain uniq url title name description image note tags folderId clicks createdDate masking showGDPR';

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const actions = Object.values(switchy.actions());
    expect(actions.map((action) => action.name).sort()).toEqual(['create_link', 'custom_api_call', 'find_links', 'update_link']);
    for (const action of actions.filter((item) => item.name !== 'custom_api_call')) {
      expect(action.audience, action.name).toBe('both');
      expect(action.aiMetadata?.description.length, action.name).toBeGreaterThan(40);
    }
    expect(actions.map((action) => `${action.name} ${action.classification}`).sort()).toEqual([
      'create_link WRITE',
      'custom_api_call WRITE',
      'find_links SEARCH',
      'update_link WRITE',
    ]);
    expect(createLinkAction.aiMetadata?.idempotent).toBe(false);
    expect(updateLinkAction.aiMetadata?.idempotent).toBe(true);
    expect(findLinksAction.aiMetadata?.idempotent).toBe(true);
    const triggers = Object.values(switchy.triggers());
    expect(triggers.map((trigger) => trigger.name)).toEqual(['new_link']);
    expect(newLinkTrigger.classification).toBe('READ');
    expect(newLinkTrigger.aiMetadata?.description.length).toBeGreaterThan(40);
    expect(Object.keys(newLinkTrigger.sampleData)).toEqual(Object.keys(ROW));
  });

  it('tells people in the custom API call that reads go through GraphQL', () => {
    expect(switchy.actions()['custom_api_call'].description).toContain('https://graphql.switchy.io/v1/graphql');
  });

  it('keeps rare options in the advanced section', () => {
    const props: Record<string, { advanced?: boolean }> = createLinkAction.props;
    const advanced = Object.entries(props).flatMap(([name, prop]) => (prop.advanced === true ? [name] : []));
    expect(advanced).toEqual(['folderId', 'expiresAt', 'expiredUrl', 'password', 'pixels', 'masking', 'showGdpr']);
  });
});

describe('auth', () => {
  function validate() {
    return call({ fn: switchyAuth.validate, ctx: { auth: TOKEN } });
  }

  it('checks the token with the workspaces query, sent as a raw Api-Authorization header', async () => {
    const calls = stubApi({ 'POST /graphql': { data: { workspaces: [{ id: 5972, name: 'Acme' }] } } });
    expect(await validate()).toEqual({ valid: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].host).toBe('graphql.switchy.io');
    expect(calls[0].headers['api-authorization']).toBe(TOKEN);
    expect(calls[0].headers['authorization']).toBeUndefined();
    expect(calls[0].body).toEqual({ query: 'query { workspaces { id name } }' });
  });

  it.each([
    ['a 401', { status: 401, body: {} }, 'Switchy did not accept the API token'],
    [
      'a GraphQL error',
      { errors: [{ message: "unexpected variables in variableValues: search" }] },
      'Switchy said: unexpected variables in variableValues: search',
    ],
    [
      'a token Switchy does not know',
      { errors: [{ message: "field \"workspaces\" not found in type: 'query_root'" }] },
      'Switchy did not accept the API token',
    ],
    ['no workspace', { data: { workspaces: [] } }, 'Switchy found no workspace for this API token'],
    ['an answer without data', 'oops', 'Switchy did not answer the request'],
  ])('rejects the token on %s', async (_, reply, message) => {
    stubApi({ 'POST /graphql': reply });
    const result = await validate();
    expect(result).toMatchObject({ valid: false, error: expect.stringContaining(message) });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });
});

describe('domain dropdown', () => {
  function options(auth: unknown) {
    return call({ fn: createLinkAction.props.domain.options, ctx: { auth } });
  }

  it('lists the domains that are not removed, by name', async () => {
    const calls = stubApi({ 'POST /graphql': { data: { domains: [{ name: 'go.acme.com' }, { name: 'acme.link' }, { name: ' ' }] } } });
    expect(await options({ secret_text: TOKEN })).toEqual({
      options: [
        { label: 'go.acme.com', value: 'go.acme.com' },
        { label: 'acme.link', value: 'acme.link' },
      ],
      disabled: false,
    });
    expect(calls[0].headers['api-authorization']).toBe(TOKEN);
    expect(calls[0].body).toEqual({ query: 'query { domains(where: {removedDate: {_is_null: true}}) { name } }' });
  });

  it('asks for a connection first', async () => {
    const calls = stubApi({});
    expect(await options(undefined)).toEqual({ options: [], disabled: true, placeholder: 'Please connect your account first' });
    expect(calls).toHaveLength(0);
  });

  it('says so when the workspace has no domain', async () => {
    stubApi({ 'POST /graphql': { data: { domains: [] } } });
    expect(await options({ secret_text: TOKEN })).toEqual({
      options: [],
      disabled: false,
      placeholder: 'No domains found. Add a custom domain in Switchy first.',
    });
  });

  it('shows why the list could not be loaded', async () => {
    stubApi({ 'POST /graphql': { status: 401, body: {} } });
    expect(await options({ secret_text: TOKEN })).toMatchObject({
      options: [],
      disabled: true,
      placeholder: expect.stringContaining('Switchy did not accept the API token'),
    });
  });
});

describe('folder and pixel dropdowns', () => {
  it('lists folders by name with their number as the value', async () => {
    const calls = stubApi({ 'POST /graphql': { data: { folders: [{ id: 10313, name: 'Campaigns' }, { id: 7, name: null }, { name: 'No id' }] } } });
    expect(await call({ fn: createLinkAction.props.folderId.options, ctx: { auth: { secret_text: TOKEN } } })).toEqual({
      options: [
        { label: 'Campaigns', value: 10313 },
        { label: '7', value: 7 },
      ],
      disabled: false,
    });
    expect(calls[0].body).toEqual({ query: 'query { folders { id name } }' });
  });

  it('lists pixels by title and platform with their ID as the value', async () => {
    const calls = stubApi({
      'POST /graphql': { data: { pixels: [{ id: 'px-1', title: 'Main pixel', platform: 'facebook' }, { id: 'px-2', title: null, platform: 'gtm' }] } },
    });
    expect(await call({ fn: createLinkAction.props.pixels.options, ctx: { auth: { secret_text: TOKEN } } })).toEqual({
      options: [
        { label: 'Main pixel · facebook', value: 'px-1' },
        { label: 'gtm', value: 'px-2' },
      ],
      disabled: false,
    });
    expect(calls[0].body).toEqual({ query: 'query { pixels { id title platform } }' });
  });

  it.each([
    ['folderId', 'No folders found. Create a folder in Switchy first.'],
    ['pixels', 'No pixels found. Add a pixel in Switchy first.'],
  ] as const)('explains an empty or unreachable %s list', async (name, emptyText) => {
    const options = createLinkAction.props[name].options;
    stubApi({ 'POST /graphql': { data: { folders: [], pixels: [] } } });
    expect(await call({ fn: options, ctx: { auth: { secret_text: TOKEN } } })).toEqual({ options: [], disabled: false, placeholder: emptyText });
    expect(await call({ fn: options, ctx: {} })).toMatchObject({ disabled: true, placeholder: 'Please connect your account first' });
    stubApi({ 'POST /graphql': { errors: [{ message: 'no access' }] } });
    expect(await call({ fn: options, ctx: { auth: { secret_text: TOKEN } } })).toMatchObject({
      disabled: true,
      placeholder: expect.stringContaining('Switchy said: no access'),
    });
  });
});

describe('create_link', () => {
  it('sends the destination and domain with autofill on, and returns the short URL', async () => {
    const calls = stubApi({ 'POST /links/create': CREATED });
    const result = await call({ fn: createLinkAction.run, ctx: makeContext({ props: MINIMAL }) });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'POST', host: 'api.switchy.io', path: '/links/create' });
    expect(calls[0].headers['api-authorization']).toBe(TOKEN);
    expect(calls[0].body).toEqual({ link: { url: 'https://acme.com/sale', domain: 'go.acme.com' }, autofill: true });
    expect(result).toEqual({
      short_url: 'https://go.acme.com/spring',
      domain: 'go.acme.com',
      slug: 'spring',
      id: 'spring',
      url: 'https://acme.com/sale',
      title: 'Spring sale',
    });
  });

  it('sends every filled field under the names Switchy documents', async () => {
    const calls = stubApi({ 'POST /links/create': CREATED });
    await call({
      fn: createLinkAction.run,
      ctx: makeContext({
        props: {
          ...MINIMAL,
          slug: ' spring ',
          title: 'Spring sale',
          description: 'Everything 20% off',
          image: 'https://acme.com/cover.jpg',
          tags: ['sale', ' ', 'spring'],
          note: 'For the newsletter',
          autofill: false,
          folderId: 10313,
          expiresAt: '2027-01-31T09:00:00+01:00',
          expiredUrl: 'https://acme.com/over',
          password: 'tulip',
          masking: true,
          showGdpr: true,
        },
      }),
    });
    expect(calls[0].body).toEqual({
      link: {
        url: 'https://acme.com/sale',
        domain: 'go.acme.com',
        id: 'spring',
        title: 'Spring sale',
        description: 'Everything 20% off',
        image: 'https://acme.com/cover.jpg',
        tags: ['sale', 'spring'],
        note: 'For the newsletter',
        folderId: 10313,
        linkExpiration: { enable: true, end: '2027-01-31T08:00:00.000Z', url: 'https://acme.com/over', timezone: 1 },
        passwordProtect: { enable: true, password: 'tulip' },
        masking: true,
        showGDPR: true,
      },
      autofill: false,
    });
  });

  it('sends the chosen pixels in the shape Switchy documents, and a folder mapped as text', async () => {
    const calls = stubApi({
      'POST /graphql': {
        data: {
          pixels: [
            { id: 'px-1', platform: 'facebook', value: '111', workspaceId: 5972 },
            { id: 'px-2', platform: 'gtm', value: 'GTM-222', workspaceId: 5972 },
          ],
        },
      },
      'POST /links/create': CREATED,
    });
    await call({ fn: createLinkAction.run, ctx: makeContext({ props: { ...MINIMAL, pixels: ['px-2'], folderId: '10313' } }) });
    expect(calls.map((item) => `${item.host}${item.path}`)).toEqual(['graphql.switchy.io/graphql', 'api.switchy.io/links/create']);
    expect(calls[0].body).toEqual({ query: 'query { pixels { id platform value workspaceId } }' });
    expect(calls[1].body).toEqual({
      link: { ...MINIMAL, folderId: 10313, pixels: [{ platform: 'gtm', value: 'GTM-222', id: 'px-2', workspaceId: 5972 }] },
      autofill: true,
    });
  });

  it('refuses a pixel Switchy does not have, before creating the link', async () => {
    const calls = stubApi({ 'POST /graphql': { data: { pixels: [] } } });
    await expect(call({ fn: createLinkAction.run, ctx: makeContext({ props: { ...MINIMAL, pixels: ['px-9'] } }) })).rejects.toThrow(
      'Switchy has no pixel with the ID px-9'
    );
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['an empty answer', { status: 201, body: {} }],
    ['a link nested under link', { status: 201, body: { link: { title: 'Spring sale' } } }],
  ])('builds the short URL from the request on %s', async (_, reply) => {
    stubApi({ 'POST /links/create': reply });
    const result = await call({ fn: createLinkAction.run, ctx: makeContext({ props: { ...MINIMAL, slug: 'spring' } }) });
    expect(result).toMatchObject({ short_url: 'https://go.acme.com/spring', domain: 'go.acme.com', slug: 'spring' });
  });

  it('leaves the short URL empty when neither the request nor the answer has a slug', async () => {
    stubApi({ 'POST /links/create': { status: 201, body: {} } });
    expect(await call({ fn: createLinkAction.run, ctx: makeContext({ props: MINIMAL }) })).toEqual({
      short_url: null,
      domain: 'go.acme.com',
      slug: null,
    });
  });

  it('returns flat snake_case fields and never the password', async () => {
    stubApi({
      'POST /links/create': {
        status: 201,
        body: {
          ...CREATED.body,
          showGDPR: false,
          folderId: 10313,
          tags: ['sale', 'spring'],
          pixels: [{ platform: 'facebook', value: '123' }],
          linkExpiration: { enable: true, end: '2027-01-31T08:00:00.000Z' },
          passwordProtect: { enable: true, password: 'tulip' },
        },
      },
    });
    const result = await call({ fn: createLinkAction.run, ctx: makeContext({ props: { ...MINIMAL, password: 'tulip' } }) });
    expect(result).toEqual({
      short_url: 'https://go.acme.com/spring',
      domain: 'go.acme.com',
      slug: 'spring',
      id: 'spring',
      url: 'https://acme.com/sale',
      title: 'Spring sale',
      show_gdpr: false,
      folder_id: 10313,
      tags: 'sale, spring',
      pixels: '[{"platform":"facebook","value":"123"}]',
      link_expiration_enable: true,
      link_expiration_end: '2027-01-31T08:00:00.000Z',
      password_protect_enable: true,
    });
    expect(JSON.stringify(result)).not.toContain('tulip');
  });

  it.each([
    [{ ...MINIMAL, expiresAt: '2027-01-31T09:00:00Z' }, 'Fill in both Expiry Date and URL After Expiry'],
    [{ ...MINIMAL, expiredUrl: 'https://acme.com/over' }, 'Fill in both Expiry Date and URL After Expiry'],
    [{ ...MINIMAL, expiresAt: 'next week', expiredUrl: 'https://acme.com/over' }, 'Expiry Date is not a date Switchy can read'],
    [{ url: ' ', domain: 'go.acme.com' }, 'Destination URL and Domain are required'],
  ])('refuses %j before calling Switchy', async (props, message) => {
    const calls = stubApi({});
    await expect(call({ fn: createLinkAction.run, ctx: makeContext({ props }) })).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });
});

describe('errors from Switchy', () => {
  it.each([
    [{ status: 401, body: { error: 'Unauthorized' } }, 'Switchy did not accept the API token. In Switchy, open the workspace'],
    [{ status: 403, body: {} }, 'Switchy did not accept the API token'],
    [{ status: 403, body: { error: 'Domain not allowed' } }, 'Switchy refused the request: Domain not allowed'],
    [{ status: 404, body: {} }, 'Switchy could not find that link. Check the domain and the slug.'],
    [{ status: 422, body: { error: 'Link id already exists' } }, 'Switchy refused the request: Link id already exists'],
    [{ status: 422, body: { error: { message: 'Invalid url' } } }, 'Switchy refused the request: Invalid url'],
    [{ status: 400, body: { message: 'link is required' } }, 'Switchy refused the request: link is required'],
    [{ status: 429, body: { error: 'Too many requests' } }, 'Switchy rate limit reached.'],
    [{ status: 500, body: '<html><body>Bad gateway</body></html>' }, 'Switchy answered with HTTP 500.'],
    [
      { status: 406, body: 'Link Expiration fields can`t be filled by be blank' },
      'Switchy refused the request: Link Expiration fields can`t be filled by be blank',
    ],
  ])('explains %j', async (reply, message) => {
    stubApi({ 'POST /links/create': reply });
    const failure = call({ fn: createLinkAction.run, ctx: makeContext({ props: MINIMAL }) });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(TOKEN);
  });
});

describe('update_link', () => {
  const PATH = 'PUT /links/by-domain/go.acme.com/spring';

  it('finds the link by domain and slug and sends only what was filled', async () => {
    const calls = stubApi({ [PATH]: { id: 'spring', domain: 'go.acme.com', title: 'New title' } });
    const result = await call({
      fn: updateLinkAction.run,
      ctx: makeContext({ props: { domain: 'go.acme.com', slug: 'spring', title: ' New title ', tags: [], note: '' } }),
    });
    expect(calls[0]).toMatchObject({ method: 'PUT', host: 'api.switchy.io', path: '/links/by-domain/go.acme.com/spring' });
    expect(calls[0].headers['api-authorization']).toBe(TOKEN);
    expect(calls[0].body).toEqual({ link: { title: 'New title' } });
    expect(result).toEqual({ short_url: 'https://go.acme.com/spring', domain: 'go.acme.com', slug: 'spring', id: 'spring', title: 'New title' });
  });

  it('changes the destination, the expiry, the password and the switches', async () => {
    const calls = stubApi({ [PATH]: {} });
    const result = await call({
      fn: updateLinkAction.run,
      ctx: makeContext({
        props: {
          domain: 'go.acme.com',
          slug: 'spring',
          url: 'https://acme.com/summer',
          folderId: 7,
          expiresAt: '2027-06-30T00:00:00Z',
          expiredUrl: 'https://acme.com/over',
          password: 'tulip',
          masking: 'off',
          showGdpr: 'on',
        },
      }),
    });
    expect(calls[0].body).toEqual({
      link: {
        url: 'https://acme.com/summer',
        folderId: 7,
        linkExpiration: { enable: true, end: '2027-06-30T00:00:00.000Z', url: 'https://acme.com/over', timezone: 1 },
        passwordProtect: { enable: true, password: 'tulip' },
        masking: false,
        showGDPR: true,
      },
    });
    expect(result).toEqual({ short_url: 'https://go.acme.com/spring', domain: 'go.acme.com', slug: 'spring' });
  });

  it('escapes the domain and slug in the address', async () => {
    const calls = stubApi({ 'PUT /links/by-domain/go.acme.com/a%2Fb%20c': {} });
    await call({ fn: updateLinkAction.run, ctx: makeContext({ props: { domain: 'go.acme.com', slug: 'a/b c', note: 'x' } }) });
    expect(calls).toHaveLength(1);
  });

  it.each([
    [{ domain: 'go.acme.com', slug: 'spring' }, 'Nothing to change'],
    [{ domain: 'go.acme.com', slug: ' ', title: 'New' }, 'Domain and Slug are required'],
    [{ domain: 'go.acme.com', slug: 'spring', expiresAt: '2027-06-30T00:00:00Z' }, 'Fill in both Expiry Date and URL After Expiry'],
  ])('refuses %j before calling Switchy', async (props, message) => {
    const calls = stubApi({});
    await expect(call({ fn: updateLinkAction.run, ctx: makeContext({ props }) })).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });

  it('says when Switchy has no such link', async () => {
    stubApi({ [PATH]: { status: 404, body: {} } });
    await expect(
      call({ fn: updateLinkAction.run, ctx: makeContext({ props: { domain: 'go.acme.com', slug: 'spring', title: 'New' } }) })
    ).rejects.toThrow('Switchy could not find that link. Check the domain and the slug.');
  });
});

describe('find_links', () => {
  it('lists the newest links with no filter, 20 at most by default, as flat rows', async () => {
    const calls = stubApi({ 'POST /graphql': { data: { links: [LINK, { id: 'bare' }] } } });
    const result = await call({ fn: findLinksAction.run, ctx: makeContext({}) });
    expect(calls[0].host).toBe('graphql.switchy.io');
    expect(calls[0].headers['api-authorization']).toBe(TOKEN);
    expect(calls[0].body).toEqual({
      query: `query ($limit: Int!) { links(order_by: {createdDate: desc}, limit: $limit) { ${COLUMNS} } }`,
      variables: { limit: 20 },
    });
    expect(result).toEqual([
      ROW,
      { ...Object.fromEntries(Object.keys(ROW).map((key) => [key, null])), slug: 'bare', tags: '' },
    ]);
  });

  it('sends the search text and filters as variables, never inside the query', async () => {
    const calls = stubApi({ 'POST /graphql': { data: { links: [] } } });
    const search = 'sale"}) { passwordProtect } #';
    const result = await call({
      fn: findLinksAction.run,
      ctx: makeContext({ props: { search, domain: 'go.acme.com', folderId: '10313', limit: 5 } }),
    });
    expect(result).toEqual([]);
    expect(calls[0].body).toEqual({
      query:
        'query ($limit: Int!, $search: String!, $domain: String!, $folderId: Int!) { links(where: {' +
        '_or: [{url: {_ilike: $search}}, {id: {_ilike: $search}}, {title: {_ilike: $search}}, {name: {_ilike: $search}}], ' +
        'domain: {_eq: $domain}, folderId: {_eq: $folderId}}, ' +
        `order_by: {createdDate: desc}, limit: $limit) { ${COLUMNS} } }`,
      variables: { limit: 5, search: `%${search}%`, domain: 'go.acme.com', folderId: 10313 },
    });
    expect(calls[0].body).toMatchObject({ query: expect.not.stringContaining('sale') });
  });

  it.each([
    [500, 100],
    [0, 1],
    ['abc', 20],
  ])('keeps a limit of %j between 1 and 100', async (limit, sent) => {
    const calls = stubApi({ 'POST /graphql': { data: { links: [] } } });
    await call({ fn: findLinksAction.run, ctx: makeContext({ props: { limit } }) });
    expect(calls[0].body).toMatchObject({ variables: { limit: sent } });
  });

  it('passes on why Switchy refused the search', async () => {
    stubApi({ 'POST /graphql': { errors: [{ message: 'field "links" not found' }] } });
    await expect(call({ fn: findLinksAction.run, ctx: makeContext({}) })).rejects.toThrow('Switchy said: field "links" not found');
  });
});

describe('new_link trigger', () => {
  const OLD = { ...LINK, id: 'old', createdDate: '2026-12-08T09:00:00+00:00' };
  const NEW = { ...LINK, id: 'new', createdDate: '2026-12-08T10:05:00+00:00' };
  const NEWER = { ...LINK, id: 'newer', createdDate: '2026-12-08T10:09:00+00:00' };

  async function enabled(props: Record<string, unknown>) {
    vi.useFakeTimers({ now: new Date('2026-12-08T10:00:00.000Z') });
    const store = makeStore();
    const ctx = makeContext({ props, extra: { store } });
    await call({ fn: newLinkTrigger.onEnable, ctx });
    return { store, ctx };
  }

  it('starts from the moment the flow is turned on, without calling Switchy', async () => {
    const calls = stubApi({});
    const { store } = await enabled({});
    expect(store.data.get('lastPoll')).toBe(Date.parse('2026-12-08T10:00:00.000Z'));
    expect(calls).toHaveLength(0);
  });

  it('returns each link created since then once, as the same flat row as Find Links', async () => {
    const { ctx } = await enabled({});
    const calls = stubApi({ 'POST /graphql': { data: { links: [NEW, OLD, { id: 'undated' }] } } });
    expect(await call({ fn: newLinkTrigger.run, ctx })).toEqual([
      { ...ROW, short_url: 'https://go.acme.com/new', slug: 'new', created_date: '2026-12-08T10:05:00+00:00' },
    ]);
    expect(calls[0].body).toEqual({
      query: `query ($limit: Int!) { links(order_by: {createdDate: desc}, limit: $limit) { ${COLUMNS} } }`,
      variables: { limit: 100 },
    });
    expect(await call({ fn: newLinkTrigger.run, ctx })).toEqual([]);
    stubApi({ 'POST /graphql': { data: { links: [NEWER, NEW, OLD] } } });
    expect(await call({ fn: newLinkTrigger.run, ctx })).toMatchObject([{ slug: 'newer' }]);
  });

  it('narrows to the chosen domain and folder with variables', async () => {
    const { ctx } = await enabled({ domain: 'go.acme.com', folderId: 10313 });
    const calls = stubApi({ 'POST /graphql': { data: { links: [] } } });
    expect(await call({ fn: newLinkTrigger.run, ctx })).toEqual([]);
    expect(calls[0].body).toEqual({
      query:
        'query ($limit: Int!, $domain: String!, $folderId: Int!) { links(where: {domain: {_eq: $domain}, folderId: {_eq: $folderId}}, ' +
        `order_by: {createdDate: desc}, limit: $limit) { ${COLUMNS} } }`,
      variables: { limit: 100, domain: 'go.acme.com', folderId: 10313 },
    });
  });

  it('shows up to five existing links when tested', async () => {
    stubApi({ 'POST /graphql': { data: { links: Array.from({ length: 7 }, (_, index) => ({ ...OLD, id: `link-${index}` })) } } });
    const result = await call({ fn: newLinkTrigger.test, ctx: makeContext({}) });
    expect(result).toHaveLength(5);
    expect(result).toMatchObject([{ slug: 'link-0', short_url: 'https://go.acme.com/link-0' }, {}, {}, {}, {}]);
  });

  it('has nothing to clean up when the flow is turned off', async () => {
    const calls = stubApi({});
    const { ctx } = await enabled({});
    await call({ fn: newLinkTrigger.onDisable, ctx });
    expect(calls).toHaveLength(0);
  });
});
