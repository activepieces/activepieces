import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPin } from '../src/lib/actions/create-pin';
import { PinterestCall, pinterestTest } from './pinterest-test-helpers';
import { pinInput } from './pin-input';

const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk';

let calls: PinterestCall[];

beforeEach(() => {
  calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('PIE-1686 Create Pin with a Base64 image', () => {
  test.each([
    { name: 'raw JPEG', media: JPEG, type: 'image/jpeg' },
    { name: 'raw PNG', media: PNG, type: 'image/png' },
    { name: 'JPEG labelled image/jpeg', media: `data:image/jpeg;base64,${JPEG}`, type: 'image/jpeg' },
    { name: 'JPEG labelled image/jpg', media: `data:image/jpg;base64,${JPEG}`, type: 'image/jpeg' },
    { name: 'JPEG labelled application/octet-stream', media: `data:application/octet-stream;base64,${JPEG}`, type: 'image/jpeg' },
    { name: 'JPEG labelled image/png', media: `data:image/png;base64,${JPEG}`, type: 'image/jpeg' },
    { name: 'JPEG labelled image/*', media: `data:image/*;base64,${JPEG}`, type: 'image/jpeg' },
    { name: 'unknown bytes labelled image/png', media: 'data:image/png;base64,AAAA', type: 'image/png' },
    { name: 'unknown bytes labelled image/jpg', media: 'data:image/jpg;base64,AAAA', type: 'image/jpeg' },
  ])('$name is sent as $type', async ({ media, type }) => {
    await run(media);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ media_source: { source_type: 'image_base64', content_type: type } });
  });

  test.each(['data:image/gif;base64,R0lGODlhAQABAAAAACw=', 'R0lGODlhAQABAAAAACw='])('a GIF is still refused before any request', async (media) => {
    await expect(run(media)).rejects.toThrow(/must be a JPEG or PNG image/);
    expect(calls).toEqual([]);
  });
});

function run(media_url: string) {
  return createPin.run(
    pinterestTest.actionContext({
      action: createPin,
      propsValue: { ...pinInput, media_source_type: 'image_base64', media_url },
    })
  );
}
