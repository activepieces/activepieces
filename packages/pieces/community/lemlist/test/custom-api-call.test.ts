import { afterEach, describe, expect, it, vi } from 'vitest';
import { lemlistCustomApiCall } from '../src/lib/actions/custom-api-call';
import { API_KEY, makeContext } from './helpers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stubRawFetch({
  status = 200,
  body = '{"ok":true}',
  contentType = 'application/json',
}: { status?: number; body?: string | Uint8Array<ArrayBuffer>; contentType?: string } = {}) {
  const sent: { url: URL; init: RequestInit; headers: Headers }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      sent.push({ url: new URL(String(input)), init, headers: new Headers(init.headers) });
      return new Response(body, { status, headers: { 'content-type': contentType } });
    })
  );
  return sent;
}

function run({ props, extra }: { props: Record<string, unknown>; extra?: Record<string, unknown> }): Promise<unknown> {
  const fn: unknown = lemlistCustomApiCall.run;
  if (typeof fn !== 'function') {
    throw new Error('not callable');
  }
  return fn(makeContext({ props: { method: 'GET', url: { url: '/contacts' }, ...props }, extra }));
}

describe('custom API call: request values', () => {
  it('joins a list mapped into a query parameter with commas', async () => {
    const sent = stubRawFetch();
    await run({ props: { queryParams: { idsOrEmails: ['ctc_1', 'ctc_2'], crmIds: [123, 456], limit: 10 } } });
    expect(Object.fromEntries(sent[0].url.searchParams.entries())).toEqual({
      idsOrEmails: 'ctc_1,ctc_2',
      crmIds: '123,456',
      limit: '10',
    });
  });

  it('joins a list mapped into a header and always sends the connection key', async () => {
    const sent = stubRawFetch();
    await run({ props: { headers: { 'X-Tags': ['a', 'b'], Authorization: 'Bearer other' } } });
    expect(sent[0].headers.get('x-tags')).toBe('a, b');
    expect(sent[0].headers.get('authorization')).toBe(`Basic ${Buffer.from(`:${API_KEY}`).toString('base64')}`);
  });

  it('leaves out empty query parameters', async () => {
    const sent = stubRawFetch();
    await run({ props: { queryParams: { a: null, b: undefined, c: 'x' } } });
    expect(sent[0].url.search).toBe('?c=x');
  });
});

describe('custom API call: body', () => {
  const post = { method: 'POST', url: { url: '/campaigns' } };

  it('sends a JSON body given as an object, a list or text', async () => {
    const sent = stubRawFetch();
    await run({ props: { ...post, body_type: 'json', body: { data: { name: 'A' } } } });
    await run({ props: { ...post, body_type: 'json', body: { data: [1, 2] } } });
    await run({ props: { ...post, body_type: 'json', body: { data: '{"name":"A"}' } } });
    expect(sent.map((call) => call.init.body)).toEqual(['{"name":"A"}', '[1,2]', '{"name":"A"}']);
    expect(sent[2].headers.get('content-type')).toBe('application/json');
  });

  it('sends the body of a step saved before Body Type existed', async () => {
    const sent = stubRawFetch();
    await run({ props: { ...post, body: { name: 'A' } } });
    expect(sent[0].init.body).toBe('{"name":"A"}');
  });

  it('sends no body when Body Type is None', async () => {
    const sent = stubRawFetch();
    await run({ props: { ...post, body_type: 'none', body: {} } });
    expect(sent[0].init.body).toBeUndefined();
  });

  it('sends form files with the type of their file name and skips blank text fields', async () => {
    const sent = stubRawFetch();
    const file = (filename: string) => ({
      fieldName: filename,
      fieldType: 'file',
      fileFieldValue: { filename, data: Buffer.from('x') },
    });
    await run({
      props: {
        ...post,
        body_type: 'form_data',
        body: {
          data: [
            file('leads.csv'),
            file('photo.JPG'),
            file('unknown.zzz'),
            { fieldName: 'title', fieldType: 'text', textFieldValue: 'Hello' },
            { fieldName: 'count', fieldType: 'text', textFieldValue: 3 },
            { fieldName: 'blank', fieldType: 'text', textFieldValue: '' },
          ],
        },
      },
    });
    const form = sent[0].init.body;
    if (!(form instanceof FormData)) {
      throw new Error('expected form data');
    }
    const typeOf = (name: string) => {
      const entry = form.get(name);
      return entry instanceof Blob ? entry.type : undefined;
    };
    expect(typeOf('leads.csv')).toBe('text/csv');
    expect(typeOf('photo.JPG')).toBe('image/jpeg');
    expect(typeOf('unknown.zzz')).toBe('application/octet-stream');
    expect(form.get('title')).toBe('Hello');
    expect(form.get('count')).toBe('3');
    expect(form.has('blank')).toBe(false);
  });
});

describe('custom API call: host guard', () => {
  it('accepts a relative path and a full lemlist URL', async () => {
    const sent = stubRawFetch();
    await run({ props: { url: { url: 'team' } } });
    await run({ props: { url: { url: 'https://api.lemlist.com/api/v2/campaigns?page=1' } } });
    expect(sent.map((call) => call.url.toString())).toEqual([
      'https://api.lemlist.com/api/team',
      'https://api.lemlist.com/api/v2/campaigns?page=1',
    ]);
  });

  it.each([
    'https://evil.example/api',
    'http://api.lemlist.com/api/team',
    '//evil.example/api',
    'https://user:pass@api.lemlist.com/api',
    'https://api.lemlist.com.evil.example/api',
    '/../admin',
    '/.%2E/admin',
  ])('refuses %s before any request', async (url) => {
    const sent = stubRawFetch();
    await expect(run({ props: { url: { url } } })).rejects.toThrow('The URL must');
    expect(sent).toHaveLength(0);
  });
});

describe('custom API call: output', () => {
  it('returns status, headers and body, with no schema hiding any of them', async () => {
    stubRawFetch();
    await expect(run({ props: {} })).resolves.toEqual({
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { ok: true },
    });
    expect(lemlistCustomApiCall.name).toBe('custom_api_call');
    expect(lemlistCustomApiCall.outputSchema).toBeUndefined();
  });

  it('writes a binary response to a file', async () => {
    stubRawFetch({ body: new Uint8Array([1, 2]), contentType: 'application/pdf' });
    await expect(run({ props: { response_is_binary: true } })).resolves.toMatchObject({
      body: 'https://files.example/output.pdf',
    });
  });

  it('keeps the request body out of errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const props = {
      method: 'POST',
      url: { url: '/campaigns' },
      body_type: 'json',
      body: { data: { note: 'private-pii' } },
    };
    stubRawFetch({ status: 400, body: '{"message":"bad"}' });
    const error = await run({ props }).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain('private-pii');
    await expect(run({ props: { ...props, failsafe: true } })).resolves.toEqual({
      response: { status: 400, body: { message: 'bad' } },
      request: { body: '[redacted]' },
    });
  });
});
