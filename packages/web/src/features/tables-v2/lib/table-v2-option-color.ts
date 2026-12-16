import { ColorName, isNil, PICKABLE_COLOR_NAMES } from '@activepieces/shared';
import { t } from 'i18next';
import type { CSSProperties } from 'react';

function buildColorStyle(
  color: ColorName | null | undefined,
): CSSProperties | undefined {
  if (isNil(color)) {
    return undefined;
  }
  const { light, dark } = OPTION_TINTS[color];
  return {
    backgroundColor: `light-dark(${light.bg}, ${dark.bg})`,
    borderColor: 'transparent',
    color: `light-dark(${light.text}, ${dark.text})`,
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

const COLORS_BY_HUE: ColorName[] = [
  ColorName.RED,
  ColorName.ORANGE,
  ColorName.YELLOW,
  ColorName.GREEN,
  ColorName.DARK_GREEN,
  ColorName.CYAN,
  ColorName.BLUE,
  ColorName.LAVENDER,
  ColorName.VIOLET,
  ColorName.PURPLE,
  ColorName.PINK,
];

export const tableV2OptionColor = {
  choices: [null, ...COLORS_BY_HUE],
  pickNextUnusedColor,
  buildColorStyle,
  findColorLabel,
};

export const OPTION_TINTS: Record<
  ColorName,
  { light: { bg: string; text: string }; dark: { bg: string; text: string } }
> = {
  [ColorName.RED]: {
    light: { bg: 'rgba(229, 72, 77, 0.14)', text: '#ce2c31' },
    dark: { bg: 'rgba(255, 99, 105, 0.2)', text: '#ff9592' },
  },
  [ColorName.ORANGE]: {
    light: { bg: 'rgba(247, 107, 21, 0.14)', text: '#cc4e00' },
    dark: { bg: 'rgba(255, 128, 31, 0.2)', text: '#ffa057' },
  },
  [ColorName.DEEP_ORANGE]: {
    light: { bg: 'rgba(229, 77, 46, 0.14)', text: '#d13415' },
    dark: { bg: 'rgba(236, 97, 66, 0.2)', text: '#ff977d' },
  },
  [ColorName.YELLOW]: {
    light: { bg: 'rgba(226, 163, 54, 0.14)', text: '#9e6c00' },
    dark: { bg: 'rgba(255, 202, 22, 0.2)', text: '#f5e147' },
  },
  [ColorName.GREEN]: {
    light: { bg: 'rgba(48, 164, 108, 0.14)', text: '#218358' },
    dark: { bg: 'rgba(61, 214, 140, 0.2)', text: '#71d083' },
  },
  [ColorName.DARK_GREEN]: {
    light: { bg: 'rgba(31, 122, 82, 0.14)', text: '#18794e' },
    dark: { bg: 'rgba(42, 157, 106, 0.2)', text: '#4cc38a' },
  },
  [ColorName.CYAN]: {
    light: { bg: 'rgba(0, 162, 199, 0.14)', text: '#107d98' },
    dark: { bg: 'rgba(35, 175, 208, 0.2)', text: '#4ccce6' },
  },
  [ColorName.BLUE]: {
    light: { bg: 'rgba(0, 144, 255, 0.14)', text: '#0d74ce' },
    dark: { bg: 'rgba(59, 158, 255, 0.2)', text: '#70b8ff' },
  },
  [ColorName.LAVENDER]: {
    light: { bg: 'rgba(142, 140, 216, 0.14)', text: '#5753c6' },
    dark: { bg: 'rgba(155, 158, 240, 0.2)', text: '#b1a9ff' },
  },
  [ColorName.VIOLET]: {
    light: { bg: 'rgba(110, 86, 207, 0.14)', text: '#6550b9' },
    dark: { bg: 'rgba(142, 122, 234, 0.2)', text: '#baa7ff' },
  },
  [ColorName.PURPLE]: {
    light: { bg: 'rgba(142, 78, 198, 0.14)', text: '#8145b5' },
    dark: { bg: 'rgba(176, 122, 230, 0.2)', text: '#d19dff' },
  },
  [ColorName.PINK]: {
    light: { bg: 'rgba(214, 64, 159, 0.14)', text: '#c2298a' },
    dark: { bg: 'rgba(230, 94, 176, 0.2)', text: '#ff8dcc' },
  },
};
