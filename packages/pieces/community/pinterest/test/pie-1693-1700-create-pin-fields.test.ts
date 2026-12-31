import { afterEach, describe, expect, test, vi } from 'vitest';
import { createPin } from '../src/lib/actions/create-pin';
import { pinInput } from './pin-input';
import { pinterestTest } from './pinterest-test-helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Create Pin media', () => {
  test('the text for agents promises images only, as the action does', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
    await expect(
      createPin.run(pinterestTest.actionContext({ action: createPin, propsValue: { ...pinInput, media_source_type: 'video_id' } }))
    ).rejects.toThrow(/Video Pins are not supported/);
    expect(calls).toEqual([]);
    expect(createPin.aiMetadata?.description).not.toMatch(/image\/video/);
    expect(createPin.aiMetadata?.description).toMatch(/cannot publish video/);
  });
});

describe('PIE-1693 Note', () => {
  test('a saved note is not sent, and the step still runs', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
    const pin = await createPin.run(
      pinterestTest.actionContext({ action: createPin, propsValue: { ...pinInput, note: 'remember this' } })
    );
    expect(pin).toEqual({ id: '9' });
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({
      board_id: '1',
      title: 'Summer salad',
      media_source: { source_type: 'image_url', url: 'https://example.com/a.jpg' },
    });
  });

  test('the field stays and says that it is not saved', () => {
    expect(createPin.props.note.description).toMatch(/no longer supports notes/);
    expect(createPin.props.note.required).toBe(false);
  });
});

describe('PIE-1700 Ad-Only Pin', () => {
  test('the form says where the Pin goes', () => {
    const { displayName, description } = createPin.props.is_removable;
    expect(displayName).toBe('Ad-Only Pin');
    expect(description).toMatch(/Ad-only Pins board/);
    expect(description).toMatch(/not shown on your profile/);
  });

  test.each([true, false])('the saved value %s is still sent as is_removable', async (is_removable) => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
    await createPin.run(pinterestTest.actionContext({ action: createPin, propsValue: { ...pinInput, is_removable } }));
    expect(calls[0].body).toMatchObject({ is_removable });
  });

  test('an ad-only Pin leaves out the board and section, because Pinterest refuses any other board', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
    await createPin.run(
      pinterestTest.actionContext({ action: createPin, propsValue: { ...pinInput, board_section_id: '7', is_removable: true } })
    );
    expect(calls[0].body).toEqual({
      title: 'Summer salad',
      media_source: { source_type: 'image_url', url: 'https://example.com/a.jpg' },
      is_removable: true,
    });
  });

  test.each([false, undefined])('a normal Pin with is_removable %s keeps its board and section', async (is_removable) => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
    await createPin.run(
      pinterestTest.actionContext({ action: createPin, propsValue: { ...pinInput, board_section_id: '7', is_removable } })
    );
    expect(calls[0].body).toMatchObject({ board_id: '1', board_section_id: '7' });
  });
});
