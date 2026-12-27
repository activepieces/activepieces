import { LocalesEnum } from '@activepieces/core-utils';
import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';

import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';

describe('formatNumberForDisplay', () => {
  const languageBefore = i18next.language;

  afterEach(() => {
    i18next.language = languageBefore;
  });

  it.each([
    { value: 0.0001, shown: '0.0001' },
    { value: 3.14159, shown: '3.14159' },
    { value: 0.1, shown: '0.1' },
    { value: 1234.5, shown: '1,234.5' },
    { value: 1.5e-7, shown: '0.00000015' },
    { value: -2, shown: '-2' },
    { value: 1e21, shown: '1,000,000,000,000,000,000,000' },
    { value: 1.5e-25, shown: '1.5E-25' },
    { value: -1e-21, shown: '-1E-21' },
  ])('shows $value as $shown, without rounding', ({ value, shown }) => {
    i18next.language = 'en';

    expect(dataGridCellValues.formatNumberForDisplay(value)).toBe(shown);
  });

  it('uses the app language', () => {
    i18next.language = 'de';

    expect(dataGridCellValues.formatNumberForDisplay(1234.5)).toBe('1.234,5');
  });
});

describe('parseNumberText', () => {
  const languageBefore = i18next.language;

  afterEach(() => {
    i18next.language = languageBefore;
  });

  it.each([
    { language: 'en', text: '', parsed: null },
    { language: 'en', text: '  ', parsed: null },
    { language: 'en', text: '-5', parsed: -5 },
    { language: 'en', text: '.5', parsed: 0.5 },
    { language: 'en', text: '1e3', parsed: 1000 },
    { language: 'en', text: '1,000', parsed: 1000 },
    { language: 'en', text: '-1,234.5', parsed: -1234.5 },
    { language: 'en', text: '１２．５', parsed: 12.5 },
    { language: 'en', text: '١٢٣', parsed: 123 },
    { language: 'en', text: '1,5', parsed: 1.5 },
    { language: 'en', text: '0,500', parsed: 0.5 },
    { language: 'en', text: '00,250', parsed: 0.25 },
    { language: 'en', text: '1234,567', parsed: 1234.567 },
    { language: 'en', text: '1,2,3', parsed: undefined },
    { language: 'en', text: '1_000', parsed: undefined },
    { language: 'en', text: '10²', parsed: undefined },
    { language: 'en', text: '①②', parsed: undefined },
    { language: 'en', text: '-', parsed: undefined },
    { language: 'en', text: '.', parsed: undefined },
    { language: 'en', text: 'abc', parsed: undefined },
    { language: 'de', text: '0,25', parsed: 0.25 },
    { language: 'de', text: '1.234,5', parsed: 1234.5 },
    { language: 'de', text: '-,5', parsed: -0.5 },
    { language: 'de', text: '1.000', parsed: 1000 },
    { language: 'de', text: '1.5', parsed: 1.5 },
    { language: 'de', text: '0.500', parsed: 0.5 },
    { language: 'de', text: '1.2.3', parsed: undefined },
    { language: 'es', text: '1234.5', parsed: 1234.5 },
    { language: 'ar', text: '١٫٥', parsed: 1.5 },
    { language: 'ar', text: '١٬٢٣٤', parsed: 1234 },
    { language: 'fr', text: '1 234,5', parsed: 1234.5 },
    { language: 'fr', text: '1\u202f234,5', parsed: 1234.5 },
    { language: 'fr', text: '0.25', parsed: 0.25 },
    { language: 'fr', text: '1 500', parsed: 1500 },
    { language: 'fr', text: '1 5', parsed: undefined },
    { language: 'fr', text: '- 5', parsed: undefined },
    { language: 'ja', text: '１２。５', parsed: 12.5 },
    { language: 'ja', text: 'ー５', parsed: -5 },
  ])('reads "$text" in $language as $parsed', ({ language, text, parsed }) => {
    i18next.language = language;

    expect(dataGridCellValues.parseNumberText(text)).toBe(parsed);
  });

  it.each([...Object.values(LocalesEnum), ARABIC_WITH_ARABIC_INDIC_DIGITS])(
    'reads back every number the grid shows or edits in %s',
    (language) => {
      i18next.language = language;

      for (const value of [-1234567.891, 0.0001, 42, 1.5e-25, 1e21]) {
        expect(
          dataGridCellValues.parseNumberText(
            dataGridCellValues.formatNumberForDisplay(value),
          ),
        ).toBe(value);
        expect(
          dataGridCellValues.parseNumberText(
            dataGridCellValues.formatNumberForEditing(value),
          ),
        ).toBe(value);
      }
    },
  );
});

describe('getIsNumberText', () => {
  const languageBefore = i18next.language;

  afterEach(() => {
    i18next.language = languageBefore;
  });

  it.each([
    { language: 'en', text: '1,2', allowed: true },
    { language: 'en', text: '-', allowed: true },
    { language: 'en', text: '1.2.3', allowed: false },
    { language: 'en', text: '12a', allowed: false },
    { language: 'en', text: '1,234.', allowed: true },
    { language: 'en', text: '１２', allowed: true },
    { language: 'en', text: '10²', allowed: false },
    { language: 'en', text: '1_0', allowed: false },
    { language: 'de', text: '1.2', allowed: true },
    { language: 'de', text: '1,2,3', allowed: false },
    { language: 'fr', text: '1 234', allowed: true },
    { language: 'ar', text: '١٫', allowed: true },
  ])(
    'lets "$text" be typed in $language: $allowed',
    ({ language, text, allowed }) => {
      i18next.language = language;

      expect(dataGridCellValues.getIsNumberText(text)).toBe(allowed);
    },
  );
});

describe('formatNumberForEditing', () => {
  const languageBefore = i18next.language;

  afterEach(() => {
    i18next.language = languageBefore;
  });

  it.each([
    { language: 'en', value: -1234.5, text: '-1234.5' },
    { language: 'de', value: -1234.5, text: '-1234,5' },
    { language: 'en', value: 1.5e-25, text: '1.5E-25' },
    { language: 'en', value: null, text: '' },
  ])(
    'writes $value in $language as "$text", without grouping',
    ({ language, value, text }) => {
      i18next.language = language;

      expect(dataGridCellValues.formatNumberForEditing(value)).toBe(text);
    },
  );

  it('writes the exponent with a letter, so the text can be typed and deleted one character at a time', () => {
    i18next.language = ARABIC_WITH_ARABIC_INDIC_DIGITS;

    const text = dataGridCellValues.formatNumberForEditing(1.5e-25);

    expect(text).toBe('١٫٥E-٢٥');
    for (let end = 1; end <= text.length; end++) {
      expect(dataGridCellValues.getIsNumberText(text.slice(0, end))).toBe(true);
    }
  });

  it.each(['ar', ARABIC_WITH_ARABIC_INDIC_DIGITS])(
    'writes no direction marks in %s',
    (language) => {
      i18next.language = language;

      for (const value of [-1234.5, -1.5e-25]) {
        expect(dataGridCellValues.formatNumberForEditing(value)).not.toMatch(
          /[\u200e\u200f\u061c]/,
        );
      }
    },
  );
});

const ARABIC_WITH_ARABIC_INDIC_DIGITS = 'ar-EG';
