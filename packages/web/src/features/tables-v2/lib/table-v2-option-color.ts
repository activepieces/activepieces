import {
  ColorName,
  isNil,
  PICKABLE_COLOR_NAMES,
  PROJECT_COLOR_SWATCH,
  swatchUtils,
} from '@activepieces/shared';
import { t } from 'i18next';
import type { CSSProperties } from 'react';

import { colorNameUtils } from '@/lib/color-name-utils';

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

function findColorLabel(color: ColorName | null): string {
  return isNil(color) ? t('Default') : colorNameUtils.findLabel(color);
}

function toChoice(color: ColorName | null | undefined): ColorName | null {
  if (isNil(color)) {
    return null;
  }
  return (
    PICKABLE_COLOR_NAMES.find(
      (choice) => PROJECT_COLOR_SWATCH[choice] === PROJECT_COLOR_SWATCH[color],
    ) ?? null
  );
}

function pickNextUnusedColor(
  options: { color?: ColorName | null }[],
): ColorName {
  const usedColors = new Set(options.map((option) => toChoice(option.color)));
  return (
    PICKABLE_COLOR_NAMES.find((color) => !usedColors.has(color)) ??
    PICKABLE_COLOR_NAMES[options.length % PICKABLE_COLOR_NAMES.length]
  );
}

const COLORS_BY_HUE = PICKABLE_COLOR_NAMES.toSorted(
  (a, b) => PROJECT_COLOR_SWATCH[a] - PROJECT_COLOR_SWATCH[b],
);

export const tableV2OptionColor = {
  choices: [null, ...COLORS_BY_HUE],
  pickNextUnusedColor,
  buildColorStyle,
  findColorLabel,
  toChoice,
};
