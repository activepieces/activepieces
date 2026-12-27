/// <reference types="vitest/globals" />

import http from 'node:http';
import { httpClient, HttpError, HttpMethod } from '../src';

let server: http.Server;
let baseUrl: string;
let reply: { status: number; headers: http.OutgoingHttpHeaders; body: Buffer };
let seenUrl: string | undefined;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    seenUrl = req.url;
    res.writeHead(reply.status, reply.headers);
    res.end(reply.body);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  baseUrl = typeof address === 'object' && address ? `http://127.0.0.1:${address.port}/` : '';
});

afterAll(() => server.close());

beforeEach(() => {
  reply = { status: 200, headers: {}, body: Buffer.from('') };
});

const send = ({ query = '', queryParams, verbatim }: { query?: string; queryParams?: Record<string, string>; verbatim?: boolean }) =>
  httpClient.sendRequest({ method: HttpMethod.GET, url: `${baseUrl}${query}`, queryParams, verbatim });

const get = (query = '', queryParams?: Record<string, string>) => send({ query, queryParams, verbatim: true });

describe('PIE-1836: the query is sent as typed', () => {
  it.each([
    ['?wsdl', '/?wsdl'],
    ['?q=a%20b', '/?q=a%20b'],
    ['?q=a+b', '/?q=a+b'],
    ['?fields=id,name&t=10:30', '/?fields=id,name&t=10:30'],
    ['?a=1&a=2#part', '/?a=1&a=2'],
    ['', '/'],
  ])('%s', async (typed, sent) => {
    await get(typed);
    expect(seenUrl).toBe(sent);
  });

  it('still encodes characters that are not allowed in a query', async () => {
    await get('?filter[x]=a|b&p=100%&n=é b');
    expect(seenUrl).toBe('/?filter%5Bx%5D=a%7Cb&p=100%25&n=%C3%A9%20b');
  });

  it('appends query params', async () => {
    await get('?wsdl', { a: 'x y&z' });
    expect(seenUrl).toBe('/?wsdl&a=x+y%26z');
    await get('', { a: '1' });
    expect(seenUrl).toBe('/?a=1');
  });
});

describe('PIE-1804: response charset', () => {
  it.each([
    ['iso-8859-1', Buffer.from('café', 'latin1'), 'café'],
    ['"ISO-8859-1"', Buffer.from('café', 'latin1'), 'café'],
    ['shift_jis', Buffer.from([0x93, 0xfa, 0x96, 0x7b]), '日本'],
    ['utf-8', Buffer.from('café'), 'café'],
    ['not-a-charset', Buffer.from('café'), 'café'],
  ])('%s', async (charset, body, expected) => {
    reply = { status: 200, headers: { 'content-type': `text/csv; charset=${charset}` }, body };
    expect((await get()).body).toBe(expected);
  });

  it('decodes JSON and error bodies too', async () => {
    reply = { status: 400, headers: { 'content-type': 'application/json;charset=latin1' }, body: Buffer.from('{"e":"é"}', 'latin1') };
    await expect(get()).rejects.toMatchObject({ response: { body: { e: 'é' } } });
  });
});

describe('JSON with a charset label', () => {
  it('is decoded as UTF-16 when it says so', async () => {
    reply = { status: 200, headers: { 'content-type': 'application/json; charset=utf-16le' }, body: Buffer.from('{"e":"plain"}', 'utf16le') };
    expect((await get()).body).toEqual({ e: 'plain' });
  });

  it('is read as UTF-8 when its bytes are UTF-8', async () => {
    reply = { status: 200, headers: { 'content-type': 'application/json; charset=ISO-8859-1' }, body: Buffer.from('{"e":"é"}') };
    expect((await get()).body).toEqual({ e: 'é' });
  });
});

describe('PIE-1818: response cookies', () => {
  it('returns every cookie', async () => {
    reply.headers = { 'set-cookie': ['a=1; Path=/', 'session=2'] };
    expect((await get()).headers?.['set-cookie']).toEqual(['a=1; Path=/', 'session=2']);
  });

  it('keeps a single cookie as text', async () => {
    reply.headers = { 'set-cookie': 'a=1' };
    expect((await get()).headers?.['set-cookie']).toBe('a=1');
  });
});

describe('requests that do not ask for verbatim values', () => {
  it.each([
    ['?q=a%20b', '/?q=a+b'],
    ['?fields=id,name&t=10:30', '/?fields=id%2Cname&t=10%3A30'],
    ['?wsdl', '/?wsdl='],
  ])('the query %s is still encoded again', async (query, sent) => {
    await send({ query });
    expect(seenUrl).toBe(sent);
  });

  it('query params are still appended', async () => {
    await send({ query: '?a=1', queryParams: { b: 'x y' } });
    expect(seenUrl).toBe('/?a=1&b=x+y');
  });

  it('text is still read as UTF-8, whatever the label says', async () => {
    reply = { status: 200, headers: { 'content-type': 'text/csv; charset=ISO-8859-1' }, body: Buffer.from('café') };
    expect((await send({})).body).toBe('café');
  });

  it('several cookies still give the last one as text', async () => {
    reply.headers = { 'set-cookie': ['a=1', 'session=2'] };
    expect((await send({})).headers?.['set-cookie']).toBe('session=2');
  });
});

describe('HttpError response headers', () => {
  it('exposes them without adding them to the message', async () => {
    reply = { status: 429, headers: { 'retry-after': '7' }, body: Buffer.from('') };
    const error = await get().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ responseHeaders: { 'retry-after': '7' } });
    expect(String(error)).not.toContain('retry-after');
    expect(Object.keys(Object(error))).not.toContain('responseHeaders');
  });
});
