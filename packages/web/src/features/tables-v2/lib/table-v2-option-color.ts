import {
  ColorName,
  isNil,
  PICKABLE_COLOR_NAMES,
  PROJECT_COLOR_SWATCH,
  swatchUtils,
} from '@activepieces/shared';
import { t } from 'i18next';
import type { CSSProperties } from 'react';

function buildColorStyle(
  color: ColorName | null | undefined,
): CSSProperties | undefined {
  if (isNil(color)) {
    return undefined;
  }
  const swatch = swatchUtils.varsFor({ index: PROJECT_COLOR_SWATCH[color] });
  return {
    backgroundColor: swatch.surface,
    borderColor: swatch.line,
    color: swatch.ink,
  };
}

function findColorLabel(name: ColorName | null): string {
  switch (name) {
    case null:
      return t('Default');
    case ColorName.RED:
      return t('Red');
    case ColorName.BLUE:
      return t('Blue');
    case ColorName.YELLOW:
      return t('Yellow');
    case ColorName.PURPLE:
      return t('Purple');
    case ColorName.GREEN:
      return t('Green');
    case ColorName.PINK:
      return t('Pink');
    case ColorName.VIOLET:
      return t('Violet');
    case ColorName.ORANGE:
    case ColorName.DEEP_ORANGE:
      return t('Orange');
    case ColorName.DARK_GREEN:
      return t('Dark green');
    case ColorName.CYAN:
      return t('Cyan');
    case ColorName.LAVENDER:
      return t('Lavender');
  }
}

function pickNextUnusedColor(
  options: { color?: ColorName | null }[],
): ColorName {
  const usedColors = new Set(options.map((option) => option.color));
  return (
    PICKABLE_COLOR_NAMES.find((color) => !usedColors.has(color)) ??
    PICKABLE_COLOR_NAMES[options.length % PICKABLE_COLOR_NAMES.length]
  );
}

export const tableV2OptionColor = {
  choices: [null, ...PICKABLE_COLOR_NAMES],
  pickNextUnusedColor,
  buildColorStyle,
  findColorLabel,
};
