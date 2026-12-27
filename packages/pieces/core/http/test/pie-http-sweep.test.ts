/// <reference types="vitest/globals" />

import http from 'node:http';
import { AuthenticationType, HttpMethod } from '@activepieces/pieces-common';
import { createMockActionContext } from '@activepieces/pieces-framework';
import { httpSendRequestAction } from '../src/lib/actions/send-http-request-action';

type SeenRequest = { url: string; headers: http.IncomingHttpHeaders; body: string; at: number };
type Reply = { status?: number; headers?: http.OutgoingHttpHeaders; body?: string };

let server: http.Server;
let baseUrl: string;
let replies: Reply[] = [];
const seen: SeenRequest[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const reply = replies[Math.min(seen.length, replies.length - 1)] ?? {};
      seen.push({ url: req.url ?? '', headers: req.headers, body, at: Date.now() });
      res.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers });
      res.end(reply.body ?? '{"ok":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  baseUrl = typeof address === 'object' && address ? `http://127.0.0.1:${address.port}/` : '';
});

afterAll(() => server.close());

beforeEach(() => {
  seen.length = 0;
  replies = [];
});

const run = (propsValue: Record<string, unknown>): Promise<unknown> =>
  httpSendRequestAction.run(
    createMockActionContext({
      propsValue: { method: HttpMethod.POST, url: baseUrl, headers: {}, queryParams: {}, failureMode: 'continue_none', ...propsValue },
    })
  );

const runForm = ({ rows, ...extra }: { rows: unknown; failureMode?: string }) =>
  run({ body_type: 'form_data', body: { data: rows }, ...extra });

const propertyContext = createMockActionContext({ propsValue: {} });
const unreachable = 'http://127.0.0.1:1/';
const now = { 'retry-after': '0' };

describe('PIE-1763: a form file that is missing', () => {
  const row = { fieldName: 'invoice', fieldType: 'file', fileFieldValue: null };

  test('stops the step and names the field, without sending or retrying', async () => {
    await expect(runForm({ rows: [row], failureMode: 'retry_all' })).rejects.toThrow(/invoice/);
    expect(seen).toHaveLength(0);
  });

  test('a link typed in the text box of a File row is reported', async () => {
    await expect(runForm({ rows: [{ ...row, textFieldValue: 'https://example.com/a.pdf' }] })).rejects.toThrow(/invoice/);
  });

  test('a link that was never turned into a file is reported, not sent as "undefined"', async () => {
    await expect(runForm({ rows: [{ ...row, fileFieldValue: 'https://example.com/a.pdf' }] })).rejects.toThrow(/invoice.*not a file/);
    expect(seen).toHaveLength(0);
  });

  test.each([
    [true, 'true'],
    [false, 'false'],
    [0, '0'],
    [['a', 'b'], '["a","b"]'],
    [{ a: 1 }, '{"a":1}'],
  ])('a Text row with %j is sent as text', async (textFieldValue, sent) => {
    await runForm({ rows: [{ fieldName: 'active', fieldType: 'text', textFieldValue }] });
    expect(seen[0].body).toContain(`name="active"\r\n\r\n${sent}\r\n`);
  });

  test('an empty file value in a Text row is ignored', async () => {
    await runForm({ rows: [{ fieldName: 'note', fieldType: 'text', textFieldValue: '', fileFieldValue: '' }] });
    expect(seen[0].body).toContain('name="note"');
  });

  test('a file put in a Text row is reported', async () => {
    const file = { filename: 'a.txt', data: Buffer.from('x') };
    await expect(runForm({ rows: [{ fieldName: 'note', fieldType: 'text', fileFieldValue: file }] })).rejects.toThrow(/note/);
  });

  test('"Continue flow on all errors" still continues, with the reason in the output', async () => {
    expect(await runForm({ rows: [row], failureMode: 'continue_all' })).toMatchObject({
      status: 0,
      body: expect.stringContaining('invoice'),
    });
  });
});

describe('PIE-1770: retry_5xx', () => {
  test.each([401, 404])('a %s fails the step after one request', async (status) => {
    replies = [{ status }];
    await expect(run({ failureMode: 'retry_5xx' })).rejects.toThrow();
    expect(seen).toHaveLength(1);
  });

  test('an unreachable server fails the step', async () => {
    await expect(run({ url: unreachable, failureMode: 'retry_5xx' })).rejects.toThrow();
  });

  test('a 5xx is retried until it works', async () => {
    replies = [{ status: 503, headers: now }, { status: 200 }];
    expect(await run({ failureMode: 'retry_5xx' })).toMatchObject({ status: 200 });
    expect(seen).toHaveLength(2);
  });
});

describe('PIE-1775: continue_4xx', () => {
  test('a 5xx is sent once and fails the step', async () => {
    replies = [{ status: 500 }];
    await expect(run({ failureMode: 'continue_4xx' })).rejects.toThrow();
    expect(seen).toHaveLength(1);
  });
});

describe('PIE-1779: wait between retries', () => {
  test('waits longer before each attempt', async () => {
    replies = [{ status: 500 }];
    await expect(run({ failureMode: 'retry_all' })).rejects.toThrow();
    expect(seen).toHaveLength(3);
    expect(seen[1].at - seen[0].at).toBeGreaterThanOrEqual(1900);
    expect(seen[2].at - seen[1].at).toBeGreaterThanOrEqual(3900);
  }, 15000);

  test('obeys Retry-After on a 429', async () => {
    replies = [{ status: 429, headers: { 'retry-after': '1' } }, { status: 200 }];
    await run({ failureMode: 'retry_all' });
    const waited = seen[1].at - seen[0].at;
    expect(waited).toBeGreaterThanOrEqual(950);
    expect(waited).toBeLessThan(1900);
  });
});

describe('PIE-1779: Retry-After with a fraction', () => {
  test('is read as seconds', async () => {
    replies = [{ status: 429, headers: { 'retry-after': '0.6' } }, {}];
    await run({ failureMode: 'retry_all' });
    const waited = seen[1].at - seen[0].at;
    expect(waited).toBeGreaterThanOrEqual(500);
    expect(waited).toBeLessThan(1900);
  });
});

describe('PIE-1779: Retry-After that is neither seconds nor a date', () => {
  test.each(['-1', '+3', '1,5', 'wait 5'])('%s falls back to the normal wait', async (value) => {
    replies = [{ status: 429, headers: { 'retry-after': value } }, {}];
    await run({ failureMode: 'retry_all' });
    expect(seen[1].at - seen[0].at).toBeGreaterThanOrEqual(1900);
  });
});

describe('PIE-1783: a Timeout that is not whole milliseconds', () => {
  test.each([2.01, 1.005, 1.2345, 0.5])('%s seconds sends the request', async (timeout) => {
    expect(await run({ timeout })).toMatchObject({ status: 200 });
  });
});

describe('PIE-1787: failure output shape', () => {
  test('an HTTP error has status, headers and body where a success has them', async () => {
    replies = [{ status: 422, headers: { 'x-request-id': 'abc' }, body: '{"error":"bad"}' }];
    expect(await run({ failureMode: 'continue_all' })).toMatchObject({
      status: 422,
      headers: { 'x-request-id': 'abc' },
      body: { error: 'bad' },
      response: { status: 422, body: { error: 'bad' } },
      request: {},
    });
  });

  test('a network error reports status 0 at the top level', async () => {
    expect(await run({ url: unreachable, failureMode: 'continue_all' })).toMatchObject({
      status: 0,
      headers: {},
      response: { status: 0 },
    });
  });
});

describe('PIE-1790: blank form text', () => {
  test.each([undefined, null, ''])('%s is sent as an empty field', async (textFieldValue) => {
    await runForm({ rows: [{ fieldName: 'nickname', fieldType: 'text', textFieldValue }] });
    expect(seen[0].body).toContain('name="nickname"\r\n\r\n\r\n');
  });
});

describe('PIE-1790: an empty list or object as form text', () => {
  test.each([[[]], [{}]])('%j is sent as an empty field', async (textFieldValue) => {
    await runForm({ rows: [{ fieldName: 'note', fieldType: 'text', textFieldValue }] });
    expect(seen[0].body).toMatch(/name="note"\r\n\r\n\r\n/);
  });
});

describe('PIE-1795: body in the wrong shape', () => {
  test.each(['form_data', 'json', 'raw'])('%s without data is refused, not sent empty', async (body_type) => {
    await expect(run({ body_type, body: { email: 'jane.doe@example.com' } })).rejects.toThrow(/data/);
    expect(seen).toHaveLength(0);
  });

  test('form data that is not a list is refused', async () => {
    await expect(runForm({ rows: { email: 'jane.doe@example.com' } })).rejects.toThrow(/list/);
  });

  test.each([
    ['an object the engine turned into one row', { email: 'jane.doe@example.com' }],
    ['a blank name with a value', { fieldName: ' ', fieldType: 'text', textFieldValue: 'x' }],
    ['a row that is only text', 'email'],
    ['an empty entry', null],
  ])('a row without a field name is refused: %s', async (_case, row) => {
    await expect(runForm({ rows: [row], failureMode: 'retry_all' })).rejects.toThrow(/Field Name/);
    expect(seen).toHaveLength(0);
  });

  test('a row added in the builder and never filled in is skipped', async () => {
    const untouched = { fieldName: '', fieldType: null, textFieldValue: '', fileFieldValue: null };
    await runForm({ rows: [untouched, { fieldName: 'kept', fieldType: 'text', textFieldValue: 'yes' }] });
    expect(seen[0].body.match(/name="[^"]*"/g)).toEqual(['name="kept"']);
  });

  test('an untouched body is still accepted', async () => {
    await run({ body_type: 'json', body: {} });
    expect(seen).toHaveLength(1);
  });
});

describe('PIE-1808: Basic Auth with a blank password', () => {
  test('password is optional and sent empty', async () => {
    const fields = await httpSendRequestAction.props.authFields.props({ authType: AuthenticationType.BASIC, auth: undefined }, propertyContext);
    expect(fields['password'].required).toBe(false);
    await run({ authType: 'BASIC', authFields: { username: 'api_key' } });
    expect(seen[0].headers.authorization).toBe(`Basic ${Buffer.from('api_key:').toString('base64')}`);
  });
});

describe('PIE-1813: blank rows', () => {
  test('blank header and query names are skipped', async () => {
    await run({ headers: { '': '', ' ': 'x', 'X-Kept': 'yes' }, queryParams: { '': '', kept: 'yes' } });
    expect(seen[0].url).toBe('/?kept=yes');
    expect(seen[0].headers['x-kept']).toBe('yes');
  });
});

describe('PIE-1824: nested values in a form-encoded body', () => {
  const send = ({ data, name = 'Content-Type' }: { data: unknown; name?: string }) =>
    run({ headers: { [name]: 'application/x-www-form-urlencoded' }, body_type: 'json', body: { data } });

  test.each(['Content-Type', 'content-type', 'CONTENT-TYPE'])('expands objects and lists, skips nulls (%s)', async (name) => {
    const data = { a: 1, ok: false, metadata: { order_id: 6735 }, expand: ['x', 'y'], items: [{ price: 'p1' }], gone: null };
    await send({ data, name });
    expect([...new URLSearchParams(seen[0].body)]).toEqual([
      ['a', '1'],
      ['ok', 'false'],
      ['metadata[order_id]', '6735'],
      ['expand[]', 'x'],
      ['expand[]', 'y'],
      ['items[0][price]', 'p1'],
    ]);
    expect(seen[0].headers['content-type']).toBe('application/x-www-form-urlencoded');
  });

  test('a name that already ends in [] is not given another one', async () => {
    await send({ data: { 'expand[]': ['x', 'y'] } });
    expect([...new URLSearchParams(seen[0].body)]).toEqual([['expand[]', 'x'], ['expand[]', 'y']]);
  });

  test('an empty list is still sent, so an API can clear the field', async () => {
    await send({ data: { tags: [], name: 'x' } });
    expect(seen[0].body).toBe('tags=&name=x');
  });
});

describe('proxy from the environment', () => {
  afterEach(() => vi.unstubAllEnvs());

  test.each([
    { timeout: undefined, name: 'NODE_USE_ENV_PROXY', value: '1' },
    { timeout: 5, name: 'NODE_USE_ENV_PROXY', value: '1' },
    { timeout: undefined, name: 'NODE_OPTIONS', value: '--use-env-proxy' },
  ])('is used when Node is told to use it by $name (timeout $timeout)', async ({ timeout, name, value }) => {
    const proxied: string[] = [];
    const proxy = http.createServer((req, res) => {
      proxied.push(req.url ?? '');
      res.end('{"via":"proxy"}');
    });
    proxy.on('connect', (req, socket) => {
      proxied.push(req.url ?? '');
      socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    });
    await new Promise<void>((resolve) => proxy.listen(0, resolve));
    const address = proxy.address();
    vi.stubEnv(name, value);
    vi.stubEnv('HTTP_PROXY', typeof address === 'object' && address ? `http://127.0.0.1:${address.port}` : '');
    vi.stubEnv('NO_PROXY', '');
    await run({ timeout }).catch(() => undefined);
    proxy.close();
    expect(proxied).toHaveLength(1);
    expect(seen).toHaveLength(0);
  });
});

describe('PIE-1827: copied transport headers', () => {
  test.each([
    ['Content-Length', '3'],
    ['content-length', '9999'],
    ['Transfer-Encoding', 'chunked'],
    ['Expect', '100-continue'],
    ['Keep-Alive', 'timeout=5'],
    ['Upgrade', 'h2c'],
  ])('%s: %s does not break the request', async (name, value) => {
    await run({ headers: { [name]: value }, body_type: 'json', body: { data: { a: 1 } } });
    expect(seen[0].body).toBe('{"a":1}');
    expect(seen[0].headers['content-length']).toBe('7');
  });
});

describe('PIE-1833: content type of a Raw body', () => {
  const sendRaw = ({ headers = {}, ...body }: { headers?: Record<string, string>; content_type?: string }) =>
    run({ headers, body_type: 'raw', body: { data: '<a/>', ...body } });

  test('offers a choice', async () => {
    const fields = await httpSendRequestAction.props.body.props({ body_type: 'raw', method: HttpMethod.POST, auth: undefined }, propertyContext);
    expect(Object.keys(fields)).toEqual(['data', 'content_type']);
  });

  test('sends the chosen type', async () => {
    await sendRaw({ content_type: 'text/xml' });
    expect(seen[0].headers['content-type']).toBe('text/xml');
  });

  test('stays JSON for steps saved before the choice existed', async () => {
    await sendRaw({});
    expect(seen[0].headers['content-type']).toBe('application/json');
  });

  test('a typed header wins', async () => {
    await sendRaw({ content_type: 'text/xml', headers: { 'content-type': 'application/soap+xml' } });
    expect(seen[0].headers['content-type']).toBe('application/soap+xml');
  });
});
