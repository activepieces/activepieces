// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { dataGridClipboardText } from '@/components/custom/data-grid/lib/data-grid-clipboard-text';

describe('parseClipboardRows', () => {
  it('reads back the exact values the grid copied, spaces and line breaks included', () => {
    const values = [
      ['A  B', '  leading', 'trailing  '],
      ['first line\nsecond line', '"quoted"', 'tab\there'],
    ];

    const rows = dataGridClipboardText.parseClipboardRows({
      ...dataGridClipboardText.toClipboardContent(values),
      fallbackColumnCount: 3,
    });

    expect(rows).toEqual(values);
  });

  it('reads back a quoted value that starts a later row', () => {
    const values = [
      ['a', 'b'],
      ['x  y\nz', 'c'],
    ];

    const rows = dataGridClipboardText.parseClipboardRows({
      ...dataGridClipboardText.toClipboardContent(values),
      fallbackColumnCount: 2,
    });

    expect(rows).toEqual(values);
  });

  it('reads the HTML table when the plain text splits the cells differently', () => {
    const rows = dataGridClipboardText.parseClipboardRows({
      text: 'first line\nsecond line\tB',
      html: '<table><tr><td>first line<br>second line</td><td>B</td></tr></table>',
      fallbackColumnCount: 2,
    });

    expect(rows).toEqual([['first line\nsecond line', 'B']]);
  });

  it('collapses the layout whitespace of an HTML table that has no plain text', () => {
    const rows = dataGridClipboardText.parseClipboardRows({
      text: '',
      html: '<table><tr><td>\n  A\n  B\n</td></tr></table>',
      fallbackColumnCount: 1,
    });

    expect(rows).toEqual([['A B']]);
  });

  it('reads plain text when there is no HTML table', () => {
    const rows = dataGridClipboardText.parseClipboardRows({
      text: 'A\tB\nC\tD',
      html: '',
      fallbackColumnCount: 2,
    });

    expect(rows).toEqual([
      ['A', 'B'],
      ['C', 'D'],
    ]);
  });
});
