import type { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';

function parsePastedCellValue(
  text: string,
  meta: DataGridColumnMeta | undefined,
): { value: unknown; isInvalid: boolean } | null {
  if (!meta?.parseValue) return null;
  const value = meta.parseValue(text);
  if (value === undefined) return null;
  return { value, isInvalid: value === null && text.trim() !== '' };
}

function parseClipboardRows({
  text,
  html,
  fallbackColumnCount,
}: {
  text: string;
  html: string;
  fallbackColumnCount: number;
}): string[][] {
  const textRows = text ? parseTsv(text, fallbackColumnCount) : [];
  const htmlRows = html ? parseHtmlTable(html) : [];
  if (htmlRows.length === 0) return textRows;
  return isSameTable({ htmlRows, textRows }) ? textRows : htmlRows;
}

function isSameTable({
  htmlRows,
  textRows,
}: {
  htmlRows: string[][];
  textRows: string[][];
}): boolean {
  return (
    htmlRows.length === textRows.length &&
    htmlRows.every((htmlRow, rowIndex) => {
      const textRow = textRows[rowIndex] ?? [];
      return (
        htmlRow.length === textRow.length &&
        htmlRow.every(
          (htmlCell, columnIndex) =>
            collapseWhitespace(htmlCell) ===
            collapseWhitespace(textRow[columnIndex] ?? ''),
        )
      );
    })
  );
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function toClipboardContent(values: string[][]) {
  return {
    text: values.map((row) => row.map(quoteTsvField).join('\t')).join('\n'),
    html: `<table><tbody>${values
      .map(
        (row) =>
          `<tr>${row
            .map((value) => `<td>${toHtmlCellText(value)}</td>`)
            .join('')}</tr>`,
      )
      .join('')}</tbody></table>`,
  };
}

function parseTsv(text: string, fallbackColumnCount: number): string[][] {
  if (text.startsWith('"') || text.includes('\t"') || text.includes('\n"')) {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentField = '';
    let i = 0;
    const pushRow = () => {
      currentRow.push(currentField);
      if (currentRow.length > 1 || currentRow.some((f) => f.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    };

    while (i < text.length) {
      const char = text[i];
      const nextChar = text[i + 1];
      const closingQuoteIndex =
        char === '"' && currentField === ''
          ? findClosingQuoteIndex({ text, openingQuoteIndex: i })
          : -1;

      if (closingQuoteIndex !== -1) {
        currentField = text
          .slice(i + 1, closingQuoteIndex)
          .replaceAll('""', '"');
        i = closingQuoteIndex + 1;
      } else if (char === '\t') {
        currentRow.push(currentField);
        currentField = '';
        i++;
      } else if (char === '\n') {
        pushRow();
        i++;
      } else if (char === '\r' && nextChar === '\n') {
        pushRow();
        i += 2;
      } else {
        currentField += char;
        i++;
      }
    }

    pushRow();
    return rows;
  }

  const lines = text.split('\n').map((l) => l.replace(/\r$/, ''));
  let maxTabCount = 0;
  for (const line of lines) {
    const n = countTabs(line);
    if (n > maxTabCount) maxTabCount = n;
  }
  const columnCount = maxTabCount > 0 ? maxTabCount + 1 : fallbackColumnCount;
  if (columnCount <= 0) return [];

  const expectedTabCount = columnCount - 1;
  const rows: string[][] = [];
  let buf = '';
  let bufTabCount = 0;

  for (const line of lines) {
    const tc = countTabs(line);

    if (tc === expectedTabCount) {
      if (buf && bufTabCount === expectedTabCount) rows.push(buf.split('\t'));
      buf = '';
      bufTabCount = 0;
      rows.push(line.split('\t'));
    } else {
      buf = buf ? `${buf}\n${line}` : line;
      bufTabCount += tc;
      if (bufTabCount === expectedTabCount) {
        rows.push(buf.split('\t'));
        buf = '';
        bufTabCount = 0;
      }
    }
  }

  if (buf && bufTabCount === expectedTabCount) rows.push(buf.split('\t'));

  return rows.length > 0
    ? rows
    : lines.filter((l) => l.length > 0).map((l) => l.split('\t'));
}

function countTabs(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s[i] === '\t') n++;
  return n;
}

function parseHtmlTable(html: string): string[][] {
  const table = new DOMParser()
    .parseFromString(html, 'text/html')
    .querySelector('table');
  if (!table) return [];
  return Array.from(table.rows).map((row) =>
    Array.from(row.cells).map(readHtmlCellText),
  );
}

function readHtmlCellText(cell: HTMLTableCellElement) {
  for (const lineBreak of Array.from(cell.querySelectorAll('br'))) {
    lineBreak.replaceWith(HTML_LINE_BREAK_MARK);
  }
  return (cell.textContent ?? '')
    .replace(/[ \t\r\n]+/g, ' ')
    .trim()
    .replaceAll(HTML_LINE_BREAK_MARK, '\n');
}

function findClosingQuoteIndex({
  text,
  openingQuoteIndex,
}: {
  text: string;
  openingQuoteIndex: number;
}): number {
  let index = openingQuoteIndex + 1;
  while (index < text.length) {
    if (text[index] !== '"') {
      index++;
    } else if (text[index + 1] === '"') {
      index += 2;
    } else {
      return isTsvFieldEnd({ text, index: index + 1 }) ? index : -1;
    }
  }
  return -1;
}

function isTsvFieldEnd({
  text,
  index,
}: {
  text: string;
  index: number;
}): boolean {
  return (
    index >= text.length ||
    text[index] === '\t' ||
    text[index] === '\n' ||
    (text[index] === '\r' && text[index + 1] === '\n')
  );
}

function toHtmlCellText(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\n', '<br>');
}

function quoteTsvField(field: string) {
  return /[\t\n\r]/.test(field) || field.startsWith('"')
    ? `"${field.replaceAll('"', '""')}"`
    : field;
}

const HTML_LINE_BREAK_MARK = '\u0001';

export const dataGridClipboardText = {
  parsePastedCellValue,
  parseClipboardRows,
  toClipboardContent,
};
