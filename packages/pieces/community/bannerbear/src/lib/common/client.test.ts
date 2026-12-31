import { describe, expect, it } from 'vitest';
import { bannerbearClient, RawV5Layer, V2Modification } from './client';

const modifications = [
  {
    name: 'title',
    text_align_h: ' Right ',
    text_align_v: 'Top',
    fill_type: 'FIT',
    disable_face_detect: false,
    disable_smart_crop: false,
  },
];

const build = (apiKey: string) =>
  bannerbearClient.buildImageRequest({ apiKey, templateUid: 'tpl', modifications });

const toV5 = ({ mod, layer }: { mod: V2Modification; layer?: RawV5Layer }) => {
  const body = bannerbearClient.buildImageRequest({
    apiKey: 'bb_ak_v5_x',
    templateUid: 'tpl',
    modifications: [{ name: 'a', ...mod }],
    layers: layer ? [{ name: 'a', ...layer }] : [],
  });
  const modifications = body['modifications'];
  return typeof modifications === 'object' && modifications !== null && 'objects' in modifications && Array.isArray(modifications.objects)
    ? modifications.objects[0]
    : undefined;
};

describe('bannerbearClient.buildImageRequest', () => {
  it('maps alignment and fill keys and values for V5 and drops false disable flags', () => {
    expect(build('bb_ak_v5_x')['modifications']).toEqual({
      objects: [
        {
          name: 'title',
          'text-align': 'right',
          'align-items': 'start',
          'background-size': 'contain',
        },
      ],
    });
  });

  it.each([
    ['text_align_v', 'center', 'align-items', 'center'],
    ['text_align_v', 'bottom', 'align-items', 'end'],
    ['fill_type', 'fill', 'background-size', 'cover'],
    ['fill_type', 'Stretch', 'background-size', 'Stretch'],
  ])('maps %s %s to %s %s', (key, value, v5Key, v5Value) => {
    const body = bannerbearClient.buildImageRequest({
      apiKey: 'bb_ak_v5_x',
      templateUid: 'tpl',
      modifications: [{ name: 'a', [key]: value }],
    });
    expect(body['modifications']).toEqual({ objects: [{ name: 'a', [v5Key]: v5Value }] });
  });

  it('keeps true disable flags on V5 when the layer type is unknown', () => {
    const body = bannerbearClient.buildImageRequest({
      apiKey: 'bb_ak_v5_x',
      templateUid: 'tpl',
      modifications: [{ name: 'a', disable_smart_crop: true }],
    });
    expect(body['modifications']).toEqual({
      objects: [{ name: 'a', disable_smart_crop: true }],
    });
  });

  it.each([
    ['text', 'color'],
    ['rectangle', 'background-color'],
    ['image', 'background-color'],
    ['svg_shape', 'fill'],
    ['qr_code', 'qr-color'],
    ['bar_code', 'barcode-color'],
    ['rating', 'rating-color'],
  ])('sends color on a V5 %s layer as %s', (type, key) => {
    expect(toV5({ layer: { type }, mod: { color: '#F00' } })).toEqual({ name: 'a', [key]: '#F00' });
  });

  it('keeps an explicit background over color', () => {
    expect(
      toV5({ layer: { type: 'rectangle' }, mod: { background: '#000', color: '#F00' } })
    ).toEqual({ name: 'a', 'background-color': '#000' });
  });

  it.each([
    [['#000', '#FFF'], 'linear-gradient(#000, #FFF)'],
    ['#000,#FFF', 'linear-gradient(#000, #FFF)'],
    [['#000'], 'linear-gradient(#000, #000)'],
    ['radial-gradient(#000, #FFF)', 'radial-gradient(#000, #FFF)'],
  ])('sends gradient %s as %s', (gradient, expected) => {
    expect(toV5({ layer: { type: 'circle' }, mod: { gradient } })).toEqual({
      name: 'a',
      'background-gradient': expected,
    });
  });

  it.each([
    [{ anchor_x: 'left', anchor_y: 'Top' }, undefined, 'top left'],
    [{ anchor_x: 'center', anchor_y: 'center' }, 'top left', 'center'],
    [{ anchor_x: 'right', anchor_y: 'center' }, undefined, 'right'],
    [{ anchor_x: 'left' }, 'bottom right', 'bottom left'],
    [{ anchor_y: 'top' }, undefined, 'top'],
  ])('sends anchors %j over %s as %s', (mod, current, expected) => {
    expect(
      toV5({ layer: { type: 'circle_image_container', 'background-position': current }, mod })
    ).toEqual({ name: 'a', 'background-position': expected });
  });

  it.each([
    [{ effect: 'Grayscale' }, { grayscale: 1 }],
    [{ effect: 'Sepia' }, { sepia: 1 }],
    [{ effect: 'Negate' }, { effect: 'Negate' }],
    [{ anchor_x: 'middle' }, { anchor_x: 'middle' }],
  ])('converts %j to %j on image containers', (mod, expected) => {
    expect(toV5({ layer: { type: 'rectangle_image_container' }, mod })).toEqual({
      name: 'a',
      ...expected,
    });
  });

  it.each([
    [{ disable_face_detect: true }, 'face', { 'ai-detect': 'off' }],
    [{ disable_face_detect: true }, 'subject', {}],
    [{ disable_smart_crop: true }, 'subject', { 'ai-detect': 'off' }],
    [{ disable_smart_crop: true }, 'face', {}],
    [{ disable_smart_crop: false, disable_face_detect: false }, 'face', {}],
  ])('converts %j on a layer with ai-detect %s', (mod, detect, expected) => {
    expect(
      toV5({ layer: { type: 'rectangle_image_container', 'ai-detect': detect }, mod })
    ).toEqual({ name: 'a', ...expected });
  });

  it('makes a V5 border visible, unless the width is 0 or a style is given', () => {
    expect(toV5({ mod: { border_width: 4 } })).toEqual({
      name: 'a',
      'border-width': 4,
      'border-style': 'solid',
    });
    expect(toV5({ mod: { border_width: 0 } })).toEqual({ name: 'a', 'border-width': 0 });
    expect(toV5({ mod: { 'border-style': 'none', border_width: 4 } })).toEqual({
      name: 'a',
      'border-width': 4,
      'border-style': 'none',
    });
  });

  it('keeps sending hide off, so saved steps render the same', () => {
    expect(toV5({ mod: { hide: false } })).toEqual({ name: 'a', hidden: false });
  });

  it('leaves the V2 body unchanged', () => {
    expect(build('v2-key')).toEqual({ template: 'tpl', modifications });
  });
});
