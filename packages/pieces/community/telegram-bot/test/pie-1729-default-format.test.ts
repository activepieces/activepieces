import { afterEach, describe, expect, test, vi } from 'vitest';
import { action, json, run, stubTelegram } from './helpers';

const FORMAT_FIELDS: [string, string][] = [
  ['send_text_message', 'format'],
  ['edit_message_text', 'format'],
  ['send_media', 'format'],
  ['send_document', 'format'],
  ['send_audio', 'format'],
  ['send_media_group', 'parse_mode'],
  ['request_approval_message', 'parse_mode'],
  ['send_poll', 'explanation_parse_mode'],
];

const sentParseMode = async (format?: string) => {
  const requests = stubTelegram();
  await run({
    name: 'send_text_message',
    props: { chat_id: '1', message: 'Total: 12.50 (paid)!', format },
  });
  return json(requests[0])['parse_mode'];
};

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1729 default format', () => {
  test.each(FORMAT_FIELDS)('%s starts on Plain Text and shows it first', (name, prop) => {
    const field = action(name).props[prop];
    expect(field.defaultValue).toBe('None');
    expect(field.options.options.map((option: { value: string }) => option.value)).toEqual([
      'None',
      'MarkdownV2',
      'HTML',
    ]);
  });

  test.each(['MarkdownV2', 'HTML'])('a saved %s choice is still sent', async (format) => {
    expect(await sentParseMode(format)).toBe(format);
  });

  test.each([undefined, 'None'])('a step with format %s is sent as plain text', async (format) => {
    expect(await sentParseMode(format)).toBeUndefined();
  });
});
