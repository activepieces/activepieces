import { afterEach, describe, expect, test, vi } from 'vitest';
import { file, hasFormField, json, MEDIA_STEPS, run, stubTelegram } from './helpers';

const LINK = 'https://example.com/a.jpg';

const send = async ({ name, type = 'photo', media }: SendParams) => {
  const requests = stubTelegram();
  await run({ name, props: { chat_id: '1', media_type: type, media } });
  return requests[0];
};

afterEach(() => vi.unstubAllGlobals());

describe.each(MEDIA_STEPS)('PIE-1748 media in %s', (name) => {
  test('a file is uploaded', async () => {
    const request = await send({ name, media: { photo: file('FILE') } });
    expect(request.url).toContain('/sendPhoto');
    expect(request.text).toContain('name="photo"; filename="a.jpg"');
    expect(request.text).toContain('FILE');
  });

  test('a file ID is sent with the same body as before', async () => {
    const request = await send({ name, media: { photoId: 'id-1' } });
    expect(json(request)).toEqual({
      photo: 'id-1',
      chat_id: '1',
      disable_notification: false,
      protect_content: false,
    });
  });

  test.each([
    [undefined],
    [{}],
    [{ photo: null, photoId: '' }],
    [{ photo: '  ' }],
    [{ photo: 'data:image/png;base64,' }],
  ])('no file and no ID is refused (%j)', async (media) => {
    await expect(send({ name, media })).rejects.toThrow(
      'No media defined. Provide either a file or an id.'
    );
  });

  test('a link that was not turned into a file is sent as a link', async () => {
    expect(json(await send({ name, media: { photo: LINK } }))['photo']).toBe(LINK);
  });

  test.each([
    ['photo', 'data:image/jpeg;base64,RklMRQ==', 'unknown.jpg'],
    ['photo', 'data:image/png;charset=utf-8;base64,RklMRQ==', 'unknown.png'],
    ['video', 'DATA:video/mp4;BASE64,RklMRQ==', 'unknown.mp4'],
    ['sticker', 'data:application/x-tgsticker;base64,RklMRQ==', 'unknown.tgs'],
    ['animation', 'data:;base64,RklMRQ==', 'unknown.bin'],
  ])('base64 that was not turned into a file is uploaded (%s, %s)', async (type, text, filename) => {
    const request = await send({ name, type, media: { [type]: text } });
    expect(request.text).toContain(`name="${type}"; filename="${filename}"`);
    expect(request.text).toContain('FILE');
  });

  test('order: file, then ID, then link, then the fields of another type', async () => {
    const other = { video: LINK, videoId: 'video-id' };
    const all = await send({ name, media: { ...other, photo: file(), photoId: 'id-1' } });
    expect(all.text).toContain('name="photo"; filename="a.jpg"');
    const idAndLink = await send({ name, media: { ...other, photo: LINK, photoId: 'id-1' } });
    expect(json(idAndLink)['photo']).toBe('id-1');
    const link = await send({ name, media: { ...other, photo: LINK } });
    expect(json(link)['photo']).toBe(LINK);
    expect(json(await send({ name, media: other }))['photo']).toBe('video-id');
  });
});

describe.each(MEDIA_STEPS)('extra media fields in %s', (name) => {
  test('the sticker emoji is sent with an upload', async () => {
    const request = await send({ name, type: 'sticker', media: { sticker: file(), emoji: 'E' } });
    expect(hasFormField({ request, name: 'emoji', value: 'E' })).toBe(true);
  });

  test('the GIF duration is sent with an upload and with an ID', async () => {
    const upload = await send({ name, type: 'animation', media: { animation: file(), duration: 7 } });
    expect(hasFormField({ request: upload, name: 'duration', value: '7' })).toBe(true);
    const byId = await send({ name, type: 'animation', media: { animationId: 'id-1', duration: 7 } });
    expect(json(byId)['duration']).toBe(7);
  });

  test('empty extra fields change nothing', async () => {
    const request = await send({ name, type: 'sticker', media: { sticker: file(), emoji: '' } });
    expect(request.text).not.toContain('name="emoji"');
    expect(request.text).not.toContain('name="duration"');
  });
});

type SendParams = {
  name: string;
  type?: string;
  media?: Record<string, unknown>;
};
