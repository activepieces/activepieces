import { afterEach, describe, expect, it, vi } from 'vitest';
import { bannerbearClient } from '../common/client';
import { bannerbearCreateImageAction } from './create-image';

const layers = [
  { name: 'title', type: 'text' },
  { name: 'box', type: 'rectangle' },
  { name: 'photo', type: 'image' },
  { name: 'code', type: 'qr_code' },
];

const fieldsByLayer = async (apiKey: string) => {
  vi.spyOn(bannerbearClient, 'request').mockImplementation(async () =>
    Reflect.apply(identity, null, [{ uid: 'tpl', config: { objects: layers } }])
  );
  const fields: Record<string, unknown> = await Reflect.apply(
    bannerbearCreateImageAction.props.modifications.props,
    null,
    [{ auth: { secret_text: apiKey }, template: 'tpl' }, {}]
  );
  return Object.fromEntries(
    layers.map(({ name }) => [
      name,
      Object.keys(fields)
        .filter((key) => key.startsWith(`${name}::`))
        .map((key) => key.slice(name.length + 2)),
    ])
  );
};

describe('Create Image layer fields', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps every field for V2 keys', async () => {
    const common = ['color', 'gradient', 'border_width', 'border_color', 'shift_x', 'shift_y', 'target', 'hide'];
    expect(await fieldsByLayer('v2-key')).toEqual({
      title: [
        'text', 'color', 'background', 'font_family', 'text_align_h', 'text_align_v', 'font_family_2', 'color_2',
        'gradient', 'border_width', 'border_color', 'shift_x', 'shift_y', 'target', 'hide',
      ],
      box: common,
      photo: [
        'image_url', 'effect', 'anchor_x', 'anchor_y', 'fill_type', 'disable_face_detect', 'disable_smart_crop',
        ...common,
      ],
      code: ['target', 'color', 'gradient', 'border_width', 'border_color', 'shift_x', 'shift_y', 'hide'],
    });
  });

  it('offers only fields V5 can apply for V5 keys', async () => {
    expect(await fieldsByLayer('bb_ak_v5_x')).toEqual({
      title: [
        'text', 'color', 'background', 'font_family', 'text_align_h', 'text_align_v', 'font_family_2', 'color_2',
        'border_width', 'border_color', 'hide',
      ],
      box: ['background', 'border_width', 'border_color', 'hide'],
      photo: ['image_url', 'fill_type', 'background', 'border_width', 'border_color', 'hide'],
      code: ['target', 'background', 'border_width', 'border_color', 'hide'],
    });
  });
});

function identity(value: unknown): unknown {
  return value;
}
