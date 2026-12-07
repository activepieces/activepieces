import { describe, expect, it } from 'vitest';

import { dataGridClipboardText } from '@/components/custom/data-grid/lib/data-grid-clipboard-text';

describe('parsePastedCellValue', () => {
  it('skips a column that has no parser', () => {
    expect(
      dataGridClipboardText.parsePastedCellValue('12', {
        label: 'Amount',
        variant: 'number',
      }),
    ).toBeNull();
  });

  it('clears the cell when a custom parser cannot read the text', () => {
    const meta = { label: 'Status', parseValue: () => null };
    expect(dataGridClipboardText.parsePastedCellValue('nope', meta)).toEqual({
      value: null,
      isInvalid: true,
    });
    expect(dataGridClipboardText.parsePastedCellValue('  ', meta)).toEqual({
      value: null,
      isInvalid: false,
    });
  });
});
