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
  it.each([
    { text: '', parsed: null },
    { text: '  ', parsed: null },
    { text: '-5', parsed: -5 },
    { text: '.5', parsed: 0.5 },
    { text: '0,25', parsed: 0.25 },
    { text: '1e3', parsed: 1000 },
    { text: '-', parsed: undefined },
    { text: 'abc', parsed: undefined },
  ])('reads "$text" as $parsed', ({ text, parsed }) => {
    expect(dataGridCellValues.parseNumberText(text)).toBe(parsed);
  });
});
