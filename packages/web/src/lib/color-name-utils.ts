import { ColorName } from '@activepieces/shared';
import { t } from 'i18next';

function findLabel(color: ColorName): string {
  switch (color) {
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
      return t('Orange');
    case ColorName.DARK_GREEN:
      return t('Dark green');
    case ColorName.CYAN:
      return t('Cyan');
    case ColorName.LAVENDER:
      return t('Lavender');
    case ColorName.DEEP_ORANGE:
      return t('Deep orange');
  }
}

function isColorName(value: string): value is ColorName {
  return Object.values<string>(ColorName).includes(value);
}

export const colorNameUtils = {
  findLabel,
  isColorName,
};
