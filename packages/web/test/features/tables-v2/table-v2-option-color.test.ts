import { ColorName, PROJECT_COLOR_SWATCH, swatchUtils } from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

import { tableV2OptionColor } from '@/features/tables-v2/lib/table-v2-option-color';

vi.mock('i18next', () => ({ t: (key: string) => key }));

describe('tableV2OptionColor', () => {
  it('draws an option with the swatch that projects use for the same colour', () => {
    const swatch = swatchUtils.varsFor({ index: PROJECT_COLOR_SWATCH[ColorName.VIOLET] });

    expect(tableV2OptionColor.buildColorStyle(ColorName.VIOLET)).toEqual({
      backgroundColor: swatch.surface,
      borderColor: swatch.line,
      color: swatch.ink,
    });
    expect(tableV2OptionColor.buildColorStyle(null)).toBeUndefined();
  });

  it('draws DEEP_ORANGE as ORANGE', () => {
    expect(tableV2OptionColor.buildColorStyle(ColorName.DEEP_ORANGE)).toEqual(
      tableV2OptionColor.buildColorStyle(ColorName.ORANGE),
    );
  });

  it('lists Default first, then every pickable colour in swatch order', () => {
    expect(tableV2OptionColor.choices).toEqual([
      null,
      ColorName.PURPLE,
      ColorName.VIOLET,
      ColorName.PINK,
      ColorName.RED,
      ColorName.ORANGE,
      ColorName.YELLOW,
      ColorName.GREEN,
      ColorName.DARK_GREEN,
      ColorName.CYAN,
      ColorName.BLUE,
      ColorName.LAVENDER,
    ]);
  });

  it('maps a colour to the menu choice that shows it', () => {
    expect(tableV2OptionColor.toChoice(ColorName.DEEP_ORANGE)).toBe(ColorName.ORANGE);
    expect(tableV2OptionColor.toChoice(ColorName.CYAN)).toBe(ColorName.CYAN);
    expect(tableV2OptionColor.toChoice(null)).toBeNull();
    expect(tableV2OptionColor.toChoice(undefined)).toBeNull();
  });

  it('counts a DEEP_ORANGE option as using ORANGE when it picks the next colour', () => {
    const options = [
      ColorName.RED,
      ColorName.BLUE,
      ColorName.YELLOW,
      ColorName.PURPLE,
      ColorName.GREEN,
      ColorName.PINK,
      ColorName.VIOLET,
      ColorName.DEEP_ORANGE,
    ].map((color) => ({ color }));

    expect(tableV2OptionColor.pickNextUnusedColor(options)).toBe(ColorName.DARK_GREEN);
  });

  it('names each colour, and no colour Default', () => {
    expect(tableV2OptionColor.findColorLabel(null)).toBe('Default');
    expect(tableV2OptionColor.findColorLabel(ColorName.DARK_GREEN)).toBe('Dark green');
  });
});
