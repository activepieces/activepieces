import { describe, expect, it } from 'vitest';
import { bannerbearClient } from './client';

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

  it('keeps true disable flags on V5', () => {
    const body = bannerbearClient.buildImageRequest({
      apiKey: 'bb_ak_v5_x',
      templateUid: 'tpl',
      modifications: [{ name: 'a', disable_smart_crop: true }],
    });
    expect(body['modifications']).toEqual({
      objects: [{ name: 'a', disable_smart_crop: true }],
    });
  });

  it('leaves the V2 body unchanged', () => {
    expect(build('v2-key')).toEqual({ template: 'tpl', modifications });
  });
});
