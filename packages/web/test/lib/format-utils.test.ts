import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';

import { formatUtils } from '@/lib/format-utils';

const APP_LANGUAGES = [
  'ar',
  'de',
  'en',
  'es',
  'fr',
  'ja',
  'nl',
  'pt',
  'ru',
  'zh',
  'zh-TW',
];

describe('parseDateOnly', () => {
  const languageBefore = i18next.language;

  afterEach(() => {
    i18next.language = languageBefore;
  });

  it.each(APP_LANGUAGES)(
    'reads back the date formatDateOnly shows in %s',
    (language) => {
      i18next.language = language;

      for (const date of [
        new Date(2026, 11, 28),
        new Date(2026, 0, 2),
        new Date(1985, 5, 15),
      ]) {
        const shown = formatUtils.formatDateOnly(date);

        expect(formatUtils.parseDateOnly(shown)).toEqual(date);
      }
    },
  );

  it.each([
    { language: 'de', text: '28.12.2026', parsed: new Date(2026, 11, 28) },
    { language: 'de', text: '28.12.26', parsed: new Date(2026, 11, 28) },
    { language: 'en', text: '1/1/85', parsed: new Date(1985, 0, 1) },
    { language: 'en', text: '1/1/50', parsed: new Date(1950, 0, 1) },
    { language: 'en', text: '1/1/49', parsed: new Date(2049, 0, 1) },
    { language: 'en', text: '1/1/05', parsed: new Date(2005, 0, 1) },
    { language: 'en', text: '1/1/0085', parsed: null },
    { language: 'en', text: '12/28/2026', parsed: new Date(2026, 11, 28) },
    { language: 'en', text: '2026/12/28', parsed: new Date(2026, 11, 28) },
    { language: 'fr', text: '02/01/2026', parsed: new Date(2026, 0, 2) },
    { language: 'en', text: '28/12/2026', parsed: null },
    { language: 'de', text: '31.02.2026', parsed: null },
    { language: 'en', text: 'Dec 28 2026', parsed: null },
    { language: 'en', text: '12/28', parsed: null },
  ])('reads $text in $language as $parsed', ({ language, text, parsed }) => {
    i18next.language = language;

    expect(formatUtils.parseDateOnly(text)).toEqual(parsed);
  });
});

describe('formatTimeOnly and parseTime', () => {
  const languageBefore = i18next.language;

  afterEach(() => {
    i18next.language = languageBefore;
  });

  it.each(APP_LANGUAGES)(
    'reads back every time formatTimeOnly shows in %s',
    (language) => {
      i18next.language = language;

      for (let hour = 0; hour < 24; hour++) {
        const shown = formatUtils.formatTimeOnly(new Date(2026, 0, 1, hour, 5));

        expect(formatUtils.parseTime(shown)).toBe(
          `${String(hour).padStart(2, '0')}:05`,
        );
      }
    },
  );
});
