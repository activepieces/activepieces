import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatMessage, groqTest } from './helpers';

const STORE_VALUE_MAX_SIZE = 512 * 1024;
const LLAMA = 'llama-3.3-70b-versatile';

function mockLimit({ limit = 8000, gone = [] }: { limit?: number; gone?: string[] } = {}) {
  return groqTest.mockGroq(({ body }) => {
    if (gone.includes(body.model)) {
      throw groqTest.groqError({ status: 404, code: 'model_not_found', message: 'gone' });
    }
    const tokens = Math.ceil(JSON.stringify(body.messages).length / 4);
    if (tokens > limit) {
      throw groqTest.groqError({
        status: 413,
        code: 'rate_limit_exceeded',
        message: `Request too large for model. Limit ${limit}, Requested ${tokens}, please reduce your message size and try again.`,
      });
    }
    return groqTest.chatReply({ content: 'ok', reasoning: 'because' });
  });
}

function ask({ initial, ...propsValue }: { initial: unknown; [prop: string]: unknown }) {
  const { store, saved } = groqTest.memoryStore(initial);
  const output = groqTest.runAction({
    name: 'ask-ai',
    propsValue: { ...groqTest.askInput, memoryKey: 'k', ...propsValue },
    store,
  });
  return { output, saved };
}

function storedBytes(messages: ChatMessage[]): number {
  return Buffer.byteLength(JSON.stringify(messages), 'utf8');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1880 a conversation that got too long', () => {
  it('drops the oldest half until Groq answers, and saves the shorter one', async () => {
    const requests = mockLimit();
    const initial = groqTest.conversation({ count: 40, words: 200 });
    const { output, saved } = ask({ initial });
    expect(await output).toMatchObject([{ Content: 'ok' }]);
    expect(requests.map(({ body }) => body.messages.length)).toEqual([41, 21]);
    expect(saved()).toEqual([...initial.slice(20), { role: 'user', content: 'hi' }, { role: 'assistant', content: 'ok' }]);
  });

  it('keeps the roles and the question, and starts the cut history with a user message', async () => {
    const requests = mockLimit();
    const system = { role: 'system', content: 'Be brief.' };
    await ask({ initial: groqTest.conversation({ count: 42, words: 200 }), roles: [system] }).output;
    expect(requests).toHaveLength(2);
    const { messages } = requests[1].body;
    expect(messages[0]).toEqual(system);
    expect(messages[1]).toMatchObject({ role: 'user', content: expect.stringMatching(/^22 /) });
    expect(messages[messages.length - 1]).toEqual({ role: 'user', content: 'hi' });
  });

  it('retries at most 5 times, the last time with the question alone', async () => {
    const requests = mockLimit({ limit: 20 });
    const { output, saved } = ask({ initial: groqTest.conversation({ count: 400, words: 20 }) });
    expect(await output).toMatchObject([{ Content: 'ok' }]);
    expect(requests.map(({ body }) => body.messages.length)).toEqual([401, 201, 101, 51, 25, 1]);
    expect(saved()).toHaveLength(2);
  });

  it("fails with Groq's message when the question alone is still too long, and leaves the memory as it was", async () => {
    const requests = mockLimit();
    const initial = groqTest.conversation({ count: 2, words: 1 });
    const { output, saved } = ask({ initial, prompt: 'word '.repeat(8000) });
    await expect(output).rejects.toThrow(/Limit 8000/);
    expect(requests.map(({ body }) => body.messages.length)).toEqual([3, 1]);
    expect(saved()).toEqual(initial);
  });

  it("control: a question that is too long by itself fails with Groq's message after one call", async () => {
    const requests = mockLimit();
    await expect(ask({ initial: null, prompt: 'word '.repeat(8000) }).output).rejects.toThrow(/Limit 8000/);
    expect(requests).toHaveLength(1);
  });

  it('also shortens after the model was replaced, and stays on the replacement', async () => {
    const requests = mockLimit({ gone: [LLAMA] });
    const { output } = ask({ initial: groqTest.conversation({ count: 40, words: 200 }), model: LLAMA });
    expect(await output).toMatchObject([{ Content: 'ok', Model: 'openai/gpt-oss-120b' }]);
    expect(requests.map(({ body }) => [body.model, body.messages.length])).toEqual([
      [LLAMA, 41],
      ['openai/gpt-oss-120b', 41],
      ['openai/gpt-oss-120b', 21],
    ]);
  });

  it('drops the oldest messages when the conversation is longer than the context of the model', async () => {
    const requests = groqTest.mockGroq(({ body }) => {
      if (body.messages.length > 5) {
        throw groqTest.groqError({
          status: 400,
          code: 'context_length_exceeded',
          message: 'Please reduce the length of the messages or completion.',
        });
      }
      return groqTest.chatReply({ content: 'ok' });
    });
    const { output, saved } = ask({ initial: groqTest.conversation({ count: 16, words: 5 }) });
    expect(await output).toMatchObject([{ Content: 'ok' }]);
    expect(requests.map(({ body }) => body.messages.length)).toEqual([17, 9, 5]);
    expect(saved()).toHaveLength(6);
  });

  it.each([400, 401, 403, 429, 500, 503])('does not retry on %i', async (status) => {
    const requests = groqTest.mockGroq(() => {
      throw groqTest.groqError({ status, code: 'other', message: 'vendor text' });
    });
    const { output } = ask({ initial: groqTest.conversation({ count: 10, words: 5 }), model: LLAMA });
    await expect(output).rejects.toThrow(/vendor text/);
    expect(requests).toHaveLength(1);
  });
});

describe('PIE-1880 what is saved', () => {
  it.each([
    { label: 'long messages', size: { count: 400, words: 400 } },
    { label: 'many short messages', size: { count: 16000, words: 1 } },
  ])('stays under the store limit with $label, and uses the room there is', async ({ size }) => {
    groqTest.mockGroq(() => groqTest.chatReply({ content: 'ok' }));
    const { output, saved } = ask({ initial: groqTest.conversation(size) });
    await output;
    const messages = saved();
    expect(messages.length).toBeGreaterThan(100);
    expect(messages.length).toBeLessThan(size.count);
    expect(messages[0].role).toBe('user');
    expect(messages.slice(-2).map(({ content }) => content)).toEqual(['hi', 'ok']);
    expect(storedBytes(messages)).toBeLessThanOrEqual(STORE_VALUE_MAX_SIZE);
    expect(storedBytes(messages)).toBeGreaterThan(490 * 1000);
  });

  it('returns a paid reply that is too large to save', async () => {
    const content = 'é'.repeat(300 * 1024);
    groqTest.mockGroq(() => groqTest.chatReply({ content }));
    const { output, saved } = ask({ initial: [] });
    expect(await output).toMatchObject([{ Content: content }]);
    expect(saved()).toEqual([]);
  });

  it.each([
    { label: 'question', prompt: 'x'.repeat(501_000), content: 'ok' },
    { label: 'reply', prompt: 'hi', content: 'x'.repeat(501_000) },
  ])('keeps the earlier conversation when the new $label is too large to save', async ({ prompt, content }) => {
    groqTest.mockGroq(() => groqTest.chatReply({ content }));
    const initial = groqTest.conversation({ count: 10, words: 5 });
    const { output, saved } = ask({ initial, prompt });
    expect(await output).toMatchObject([{ Content: content }]);
    expect(saved()).toEqual(initial);
  });

  it('keeps all of it when it was shortened only for a question that is too large to save', async () => {
    const requests = mockLimit({ limit: 126_000 });
    const initial = groqTest.conversation({ count: 10, words: 400 });
    const { output, saved } = ask({ initial, prompt: 'x'.repeat(501_000) });
    expect(await output).toMatchObject([{ Content: 'ok' }]);
    expect(requests.length).toBeGreaterThan(1);
    expect(saved()).toEqual(initial);
  });

  it.each([
    'Here is your sample:\n<think>2+2 is 4</think>\n4',
    '<think>2+2 is 4</think>4',
    '<think> is the tag that DeepSeek R1 opens its reasoning with.',
  ])('keeps the answer %j in full over later runs when its reasoning came separately', async (content) => {
    const { store, saved } = groqTest.memoryStore([]);
    const run = () =>
      groqTest.runAction({ name: 'ask-ai', propsValue: { ...groqTest.askInput, memoryKey: 'k' }, store });
    groqTest.mockGroq(() => groqTest.chatReply({ content, reasoning: 'because' }));
    await run();
    expect(saved()[1]).toMatchObject({ role: 'assistant', content });

    vi.restoreAllMocks();
    const requests = groqTest.mockGroq(() => groqTest.chatReply({ content: 'ok' }));
    await run();
    await run();
    expect(requests).toHaveLength(2);
    for (const { body } of requests) {
      expect(body.messages.slice(0, 2)).toEqual([
        { role: 'user', content: 'hi' },
        { role: 'assistant', content },
      ]);
    }
  });

  it('keeps a complete reply that starts with an unclosed tag, also without separate reasoning', async () => {
    const content = '<think> is the tag that DeepSeek R1 opens its reasoning with.';
    const requests = groqTest.mockGroq(() => groqTest.chatReply({ content }));
    const { output, saved } = ask({ initial: [{ role: 'user', content: 'a' }, { role: 'assistant', content }] });
    await output;
    expect(requests[0].body.messages[1]).toEqual({ role: 'assistant', content });
    expect(saved()[3]).toEqual({ role: 'assistant', content });
  });

  it('sends a reply that an earlier version saved with its own reasoning unchanged', async () => {
    const requests = groqTest.mockGroq(() => groqTest.chatReply({ content: 'ok' }));
    const content = 'Write <think>x</think> around it.';
    await ask({
      initial: [
        { role: 'user', content: 'a' },
        { role: 'assistant', content, reasoning: 'because' },
      ],
    }).output;
    expect(requests[0].body.messages[1]).toEqual({ role: 'assistant', content });
  });

  it.each([
    { from: 'the field', reply: { content: '391', reasoning: 'because' } },
    { from: '<think> tags', reply: { content: '<think>because</think>391' } },
  ])('has no reasoning from $from', async ({ reply }) => {
    groqTest.mockGroq(() => groqTest.chatReply(reply));
    const { output, saved } = ask({ initial: [] });
    await output;
    expect(saved()).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: '391' },
    ]);
  });

  it('drops the reasoning that earlier versions saved, and keeps tags that a user typed', async () => {
    const requests = groqTest.mockGroq(() => groqTest.chatReply({ content: 'ok' }));
    await ask({
      initial: [
        { role: 'user', content: 'what is <think>x</think>?' },
        { role: 'assistant', content: 'a tag', reasoning: 'because' },
        { role: 'user', content: 'b' },
        { role: 'assistant', content: '<think>because</think>c' },
      ],
    }).output;
    expect(requests[0].body.messages).toEqual([
      { role: 'user', content: 'what is <think>x</think>?' },
      { role: 'assistant', content: 'a tag' },
      { role: 'user', content: 'b' },
      { role: 'assistant', content: 'c' },
      { role: 'user', content: 'hi' },
    ]);
  });

  it('control: a short conversation is sent and saved in full', async () => {
    const requests = groqTest.mockGroq(() => groqTest.chatReply({ content: 'ok' }));
    const initial = [
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'b' },
    ];
    const { output, saved } = ask({ initial });
    await output;
    expect(requests[0].body.messages).toEqual([...initial, { role: 'user', content: 'hi' }]);
    expect(saved()).toEqual([...initial, { role: 'user', content: 'hi' }, { role: 'assistant', content: 'ok' }]);
  });

  it('control: nothing is read or saved without a memory ID', async () => {
    const requests = groqTest.mockGroq(() => groqTest.chatReply({ content: 'ok' }));
    const { output, saved } = ask({ initial: [{ role: 'user', content: 'a' }], memoryKey: undefined });
    await output;
    expect(requests[0].body.messages).toEqual([{ role: 'user', content: 'hi' }]);
    expect(saved()).toEqual([{ role: 'user', content: 'a' }]);
  });
});
