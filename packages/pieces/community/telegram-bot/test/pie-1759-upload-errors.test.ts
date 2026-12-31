import { afterEach, describe, expect, test, vi } from 'vitest';
import { file, run, stubTelegram, telegramError } from './helpers';

const upload = file('FILEBYTES');

const UPLOADS: [string, Record<string, unknown>][] = [
  ['send_media', { media_type: 'photo', media: { photo: upload } }],
  ['telegram_send_photo_or_video', { media_type: 'photo', media: { photo: upload } }],
  ['send_document', { document: upload }],
  ['telegram_send_document', { document: upload }],
  ['send_audio', { audio: upload }],
  ['telegram_send_audio', { audio: upload }],
];

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1759 upload errors', () => {
  test.each(UPLOADS)('%s shows the reason and not the file', async (name, props) => {
    const requests = stubTelegram(() =>
      telegramError({ description: 'Bad Request: chat not found' })
    );
    const message = await run({ name, props: { chat_id: '1', ...props } }).then(
      () => 'no error',
      (error: Error) => error.message
    );
    expect(message).toContain('Bad Request: chat not found');
    expect(requests[0].text).toContain('FILEBYTES');
    const bytes = [...Buffer.from('FILEBYTES')].join(',');
    expect(message.includes(bytes) || message.includes('FILEBYTES')).toBe(false);
  });
});
