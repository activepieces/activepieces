import { ApFile } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { groqTest } from './helpers';

const steps = ['transcribe-audio', 'translate-audio'];

function serve({ body, status = 200 }: { body: string; status?: number }) {
  const fetchMock = vi.fn(async (_url: string, _init: { body: FormData }) => new Response(body, { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function run({ name, responseFormat }: { name: string; responseFormat?: string }) {
  return groqTest.runAction({
    name,
    propsValue: { file: new ApFile('a.wav', Buffer.from('x')), model: 'whisper-large-v3', responseFormat },
  });
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PIE-1846 Response Format Text gives an object with text', () => {
  it.each(steps)('%s wraps the plain text that Groq returns', async (name) => {
    const fetchMock = serve({ body: 'hello world' });
    expect(await run({ name, responseFormat: 'text' })).toEqual({ text: 'hello world' });
    expect(fetchMock.mock.calls[0][1].body.get('response_format')).toBe('text');
  });

  it.each(['42', '1.50', 'true', 'null', '"quoted"', ''])('keeps the words %j as text', async (words) => {
    serve({ body: words });
    expect(await run({ name: 'transcribe-audio', responseFormat: 'text' })).toEqual({ text: words });
  });

  it.each(steps)("%s keeps Groq's own error for Text and never shows the key", async (name) => {
    const vendorBody = { error: { message: 'could not process file', type: 'invalid_request_error' } };
    serve({ status: 400, body: JSON.stringify(vendorBody) });
    const error = await run({ name, responseFormat: 'text' }).catch((reason: unknown) => reason);
    expect(error).toMatchObject({ response: { status: 400, body: vendorBody } });
    expect(String(error)).not.toContain(groqTest.auth.secret_text);
  });

  it('keeps an error page that is not JSON', async () => {
    serve({ status: 502, body: 'Bad gateway' });
    await expect(run({ name: 'transcribe-audio', responseFormat: 'text' })).rejects.toMatchObject({
      response: { status: 502, body: 'Bad gateway' },
    });
  });

  it.each(steps)('control: %s returns JSON and Verbose JSON as Groq sends them', async (name) => {
    const body = { text: 'hello world', x_groq: { id: 'req_example' } };
    serve({ body: JSON.stringify(body) });
    expect(await run({ name, responseFormat: 'json' })).toEqual(body);
    expect(await run({ name, responseFormat: 'verbose_json' })).toEqual(body);
    expect(await run({ name })).toEqual(body);
  });
});
