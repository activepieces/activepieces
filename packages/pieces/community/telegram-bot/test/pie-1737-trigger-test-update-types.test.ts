import { afterEach, describe, expect, test, vi } from 'vitest';
import { BOT_TOKEN, fakeBot, json, trigger, triggerContext, Update } from './helpers';

const PUBLISHED = 'https://ap.example/x';
const UPDATE_TYPES = [
  'message',
  'edited_message',
  'channel_post',
  'edited_channel_post',
  'callback_query',
  'inline_query',
  'chosen_inline_result',
  'poll',
  'poll_answer',
  'my_chat_member',
  'chat_member',
  'chat_join_request',
];
const TWO_UPDATES: Update[] = [
  { update_id: 1, message: { text: 'hi' } },
  { update_id: 2, callback_query: { id: 'x' } },
];

const testTrigger = async ({ types, webhookUrl, updates = TWO_UPDATES }: TestTriggerParams) => {
  const { requests } = fakeBot({ webhookUrl, updates });
  const output = await trigger().test(triggerContext({ updateTypes: types }));
  return { output, requests };
};

const keys = (update: unknown) => Object.keys(Object(update));

const ids = (output: unknown[]) =>
  output.map((update) =>
    typeof update === 'object' && update !== null && 'update_id' in update
      ? update.update_id
      : undefined
  );

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1737 testing the trigger before publishing', () => {
  test.each([[undefined], [[]]])('no chosen type (%s) returns every update', async (types) => {
    const { output, requests } = await testTrigger({ types });
    expect(ids(output)).toEqual([1, 2]);
    expect(requests[1].url).toBe(`https://api.telegram.org/bot${BOT_TOKEN}/getUpdates`);
    expect(json(requests[1])).toEqual({ offset: -100, limit: 100, allowed_updates: [] });
  });

  test('only the chosen types come back', async () => {
    const { output, requests } = await testTrigger({ types: ['callback_query'] });
    expect(ids(output)).toEqual([2]);
    expect(json(requests[1])['allowed_updates']).toEqual(['callback_query']);
  });

  test('no matching update returns nothing', async () => {
    const { output } = await testTrigger({ types: ['poll'] });
    expect(output).toEqual([]);
  });

  test('the last five matching updates are found behind many others', async () => {
    const taps = Array.from({ length: 7 }, (_, i) => ({ update_id: i + 1, callback_query: {} }));
    const messages = Array.from({ length: 50 }, (_, i) => ({ update_id: i + 8, message: {} }));
    const { output } = await testTrigger({
      types: ['callback_query'],
      updates: [...taps, ...messages],
    });
    expect(ids(output)).toEqual([3, 4, 5, 6, 7]);
  });
});

describe('PIE-1737 testing the trigger after publishing', () => {
  test('the form offers exactly the types covered here', () => {
    const options: { value: string }[] = trigger().props.update_types.options.options;
    expect(options.map(({ value }) => value)).toEqual(UPDATE_TYPES);
  });

  test.each([[undefined], [[]]])('no chosen type (%s) returns the message sample', async (types) => {
    const { output, requests } = await testTrigger({ types, webhookUrl: PUBLISHED });
    expect(output).toEqual([trigger().sampleData]);
    expect(requests).toHaveLength(1);
  });

  test.each(UPDATE_TYPES)('the sample is a %s', async (type) => {
    const { output } = await testTrigger({ types: [type], webhookUrl: PUBLISHED });
    expect(output).toHaveLength(1);
    expect(keys(output[0])).toEqual(['update_id', type]);
  });

  test('every chosen type has its own sample', async () => {
    const { output } = await testTrigger({
      types: ['message', 'poll_answer'],
      webhookUrl: PUBLISHED,
    });
    expect(output.map((update) => keys(update)[1])).toEqual(['message', 'poll_answer']);
  });

  test('the sample has no field that Telegram never sends', () => {
    expect(trigger().sampleData).toHaveProperty('message.text');
    expect(trigger().sampleData).not.toHaveProperty('message.parse_mode');
  });
});

type TestTriggerParams = {
  types?: string[];
  webhookUrl?: string;
  updates?: Update[];
};
