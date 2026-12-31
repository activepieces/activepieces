import { afterEach, describe, expect, test, vi } from 'vitest';
import { action, file, json, MEDIA_STEPS, run, stubTelegram } from './helpers';

const PATHS: [string, string][] = [
  ['photo', '/sendPhoto'],
  ['video', '/sendVideo'],
  ['sticker', '/sendSticker'],
  ['animation', '/sendAnimation'],
];

const SHOWN_AND_SENT = PATHS.flatMap(([shown]) =>
  PATHS.filter(([type]) => type !== shown).map(([type, path]) => ({ shown, type, path }))
);

afterEach(() => vi.unstubAllGlobals());

describe.each(MEDIA_STEPS)('PIE-1761 mapped Media Type in %s', (name) => {
  test.each(SHOWN_AND_SENT)('the form shows $shown, the run sends a $type', async ({ shown, type, path }) => {
    const requests = stubTelegram();
    await run({ name, props: { chat_id: '1', media_type: type, media: { [shown]: file() } } });
    await run({ name, props: { chat_id: '1', media_type: type, media: { [`${shown}Id`]: 'id-1' } } });
    expect(requests[0].url).toContain(path);
    expect(requests[0].text).toContain(`name="${type}"; filename="a.jpg"`);
    expect(requests[1].url).toContain(path);
    expect(json(requests[1])[type]).toBe('id-1');
  });

  test('an unknown type is still refused', async () => {
    stubTelegram();
    await expect(
      run({ name, props: { chat_id: '1', media_type: 'voice', media: { photo: file() } } })
    ).rejects.toThrow('Unknown media type method (voice)');
  });
});

describe('PIE-1761 help text', () => {
  test('the note says which field a mapped type uses', () => {
    expect(action('send_media').props.file_info.description).toContain('When Media Type is mapped');
  });
});
