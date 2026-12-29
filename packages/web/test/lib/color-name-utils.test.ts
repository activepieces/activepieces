import { ColorName } from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

import { colorNameUtils } from '@/lib/color-name-utils';

vi.mock('i18next', () => ({ t: (key: string) => key }));

describe('colorNameUtils', () => {
  it('accepts a stored colour name and rejects anything else', () => {
    expect(colorNameUtils.isColorName(ColorName.DEEP_ORANGE)).toBe(true);
    expect(colorNameUtils.isColorName('#ff0000')).toBe(false);
    expect(colorNameUtils.isColorName('deep_orange')).toBe(false);
  });

  it('names every colour', () => {
    expect(colorNameUtils.findLabel(ColorName.DEEP_ORANGE)).toBe('Deep orange');
    expect(colorNameUtils.findLabel(ColorName.LAVENDER)).toBe('Lavender');
  });
});
