import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { groqTest } from './helpers';

const LLAMA = 'llama-3.3-70b-versatile';
const REPLACEMENT = 'openai/gpt-oss-120b';
const reply = { body: JSON.stringify(groqTest.chatReply({ content: 'ok' })) };

function serve(answers: Answer[]) {
  const bodies: string[] = [];
  vi.stubGlobal('fetch', async (_url: string, { body }: { body: string }) => {
    const answer = answers[bodies.length];
    bodies.push(body);
    if (answer instanceof Error) {
      throw answer;
    }
    return new Response(answer.body, { status: answer.status ?? 200 });
  });
  return () => bodies.map((body) => JSON.parse(body));
}

function errorReply({ status, code }: { status: number; code: string }) {
  return { status, body: JSON.stringify({ error: { message: 'vendor text', type: 'invalid_request_error', code } }) };
}

function ask({ initial = null, ...propsValue }: { initial?: unknown; [prop: string]: unknown }) {
  const { store, saved } = groqTest.memoryStore(initial);
  const output = groqTest.runAction({
    name: 'ask-ai',
    propsValue: { ...groqTest.askInput, memoryKey: 'k', ...propsValue },
    store,
  });
  return { output, saved };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Ask AI over the real HTTP client', () => {
  it.each([
    { status: 404, code: 'model_not_found' },
    { status: 400, code: 'model_decommissioned' },
  ])('PIE-1885 uses the replacement after $status $code', async (gone) => {
    const sent = serve([errorReply(gone), reply]);
    expect(await ask({ model: LLAMA }).output).toMatchObject([{ Content: 'ok', Model: REPLACEMENT }]);
    expect(sent().map(({ model }) => model)).toEqual([LLAMA, REPLACEMENT]);
  });

  it.each(['<html>', '', 'null', '{"error":null}', '{"error":"text"}', '{"error":{"code":null}}'])(
    'PIE-1885 keeps the error when the 404 body is %j',
    async (body) => {
      const sent = serve([{ status: 404, body }, reply]);
      await expect(ask({ model: LLAMA }).output).rejects.toMatchObject({ response: { status: 404 } });
      expect(sent().map(({ model }) => model)).toEqual([LLAMA]);
    }
  );

  it.each([errorReply({ status: 413, code: 'rate_limit_exceeded' }), { status: 413, body: '<html>' }])(
    'PIE-1880 shortens the conversation after a 413 with the body $body',
    async (tooLarge) => {
      const sent = serve([tooLarge, reply]);
      const { output, saved } = ask({ initial: groqTest.conversation({ count: 8, words: 1 }) });
      await output;
      expect(sent().map(({ messages }) => messages.length)).toEqual([9, 5]);
      expect(saved()).toHaveLength(6);
    }
  );

  it('PIE-1880 a network error after a 413 leaves the memory as it was', async () => {
    const sent = serve([errorReply({ status: 413, code: 'rate_limit_exceeded' }), new TypeError('fetch failed')]);
    const initial = groqTest.conversation({ count: 8, words: 1 });
    const { output, saved } = ask({ initial, model: LLAMA });
    await expect(output).rejects.toThrow('fetch failed');
    expect(sent()).toHaveLength(2);
    expect(saved()).toEqual(initial);
  });

  it('PIE-1880 sends an old saved reply that has no text, without its reasoning', async () => {
    const sent = serve([reply]);
    const question = { role: 'user', content: 'a' };
    await ask({ initial: [question, { role: 'assistant', content: null, reasoning: 'because' }] }).output;
    expect(sent()[0].messages).toEqual([question, { role: 'assistant', content: null }, { role: 'user', content: 'hi' }]);
  });

  it.each([
    { label: 'emoji', content: '\u{1F600}'.repeat(200) },
    { label: 'Chinese', content: '\u4e2d'.repeat(300) },
    { label: 'escaped', content: '"\\\n\u0001'.repeat(100) },
  ])('PIE-1880 stays under the store limit with $label text', async ({ content }) => {
    serve([reply]);
    const initial = Array.from({ length: 2000 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content }));
    const { output, saved } = ask({ initial });
    await output;
    expect(saved().length).toBeGreaterThan(100);
    expect(Buffer.byteLength(JSON.stringify(saved()))).toBeLessThanOrEqual(512 * 1024);
  });

  it('PIE-1890 leaves out null and blank settings and keeps 0', async () => {
    const sent = serve([reply]);
    await ask({ temperature: null, topP: '', frequencyPenalty: 0, roles: '' }).output;
    expect(sent()).toEqual([
      { model: REPLACEMENT, messages: [{ role: 'user', content: 'hi' }], frequency_penalty: 0, max_completion_tokens: 2048 },
    ]);
  });
});

describe('PIE-1887 a forced function', () => {
  it('in Additional Fields reaches Groq when Tool Choice is empty', async () => {
    const sent = serve([reply]);
    const toolChoice = { type: 'function', function: { name: 'f' } };
    await groqTest.runAction({
      name: 'groq_create_chat_completion',
      propsValue: { modelId: 'm', messages: [{ role: 'user', content: 'x' }], additionalFields: { tool_choice: toolChoice } },
    });
    expect(sent()[0].tool_choice).toEqual(toolChoice);
  });
});

type Answer = Error | { status?: number; body: string };
