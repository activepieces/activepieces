import { LocalesEnum } from '@activepieces/core-utils';

function toLocale(language: string): LocalesEnum {
  const locale = Object.values(LocalesEnum).find((value) => value === language);
  return locale ?? LocalesEnum.ENGLISH;
}

function activeLocale({
  resolvedLanguage,
  language,
}: {
  resolvedLanguage?: string;
  language: string;
}): LocalesEnum {
  return toLocale(resolvedLanguage ?? language);
}

export const localesMap = {
  [LocalesEnum.CHINESE_SIMPLIFIED]: '简体中文',
  [LocalesEnum.GERMAN]: 'Deutsch',
  [LocalesEnum.ENGLISH]: 'English',
  [LocalesEnum.SPANISH]: 'Español',
  [LocalesEnum.FRENCH]: 'Français',
  [LocalesEnum.JAPANESE]: '日本語',
  [LocalesEnum.DUTCH]: 'Nederlands',
  [LocalesEnum.PORTUGUESE]: 'Português',
  [LocalesEnum.CHINESE_TRADITIONAL]: '繁體中文',
};

export const localeUtils = { toLocale, activeLocale };
