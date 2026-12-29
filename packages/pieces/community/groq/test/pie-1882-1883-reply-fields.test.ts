import { afterEach, describe, expect, it, vi } from 'vitest';
import { groqTest } from './helpers';

function ask(reply: Parameters<typeof groqTest.chatReply>[0]) {
  groqTest.mockGroq(() => groqTest.chatReply(reply));
  return groqTest.runAction({ name: 'ask-ai', propsValue: groqTest.askInput });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1882 a reply that was cut off', () => {
  it('has Truncated true', async () => {
    expect(await ask({ content: 'Once upon', finishReason: 'length' })).toMatchObject([
      { Content: 'Once upon', Truncated: true },
    ]);
  });

  it.each(['', null])('has Truncated true when the reasoning used all tokens (content %j)', async (content) => {
    expect(await ask({ content, reasoning: 'Let me', finishReason: 'length' })).toMatchObject([
      { Think: 'Let me', Content: '', Truncated: true },
    ]);
  });

  it('control: a complete reply keeps its Content and has Truncated false', async () => {
    expect(await ask({ content: 'ok' })).toEqual([
      { Think: null, Content: 'ok', Truncated: false, Model: 'openai/gpt-oss-120b' },
    ]);
  });
});

describe('PIE-1883 Think', () => {
  it('comes from message.reasoning', async () => {
    expect(await ask({ content: '391', reasoning: '17*23' })).toMatchObject([{ Think: '17*23', Content: '391' }]);
  });

  it('control: comes from <think> tags', async () => {
    expect(await ask({ content: '<think>17*23</think>391' })).toMatchObject([{ Think: '17*23', Content: '391' }]);
  });

  it('falls back to the tags when message.reasoning is empty', async () => {
    expect(await ask({ content: '<think>17*23</think>391', reasoning: '' })).toMatchObject([
      { Think: '17*23', Content: '391' },
    ]);
  });

  it('holds the reasoning that was cut off before its closing tag', async () => {
    expect(await ask({ content: '<think>17*2', finishReason: 'length' })).toMatchObject([
      { Think: '17*2', Content: '', Truncated: true },
    ]);
  });

  it.each([
    { content: 'Here is your sample:\n<think>2+2 is 4</think>\n4', finishReason: 'stop' },
    { content: '<think> is the tag that DeepSeek R1 opens its reasoning with.', finishReason: 'stop' },
    { content: '<think> is the tag that', finishReason: 'length' },
  ])('leaves $content ($finishReason) unchanged when message.reasoning has text', async (reply) => {
    expect(await ask({ ...reply, reasoning: 'because' })).toMatchObject([
      { Think: 'because', Content: reply.content, Truncated: reply.finishReason === 'length' },
    ]);
  });

  it('leaves an unclosed tag in the Content of a complete reply', async () => {
    const content = '<think> is the tag that DeepSeek R1 opens its reasoning with.';
    expect(await ask({ content })).toMatchObject([{ Think: null, Content: content, Truncated: false }]);
  });

  it('is offered by the output schema, with every other field', () => {
    expect(groqTest.findAction('ask-ai').outputSchema).toMatchObject({
      fields: [{ listItems: [{ key: 'Content' }, { key: 'Think' }, { key: 'Truncated' }, { key: 'Model' }] }],
    });
  });
});
