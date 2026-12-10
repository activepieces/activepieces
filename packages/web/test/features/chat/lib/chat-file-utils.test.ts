import { describe, expect, it, vi } from 'vitest';

import { chatFileUtils } from '@/features/chat/lib/chat-file-utils';

vi.mock('i18next', () => ({ t: (key: string) => key }));

describe('chatFileUtils.kindOf', () => {
  it.each([
    ['photo.PNG', 'image/png', 'Image'],
    ['photo.webp', '', 'Image'],
    ['report.pdf', 'application/octet-stream', 'PDF'],
    ['leads.csv', 'text/csv', 'CSV'],
    ['leads.csv', 'application/vnd.ms-excel', 'CSV'],
    ['notes.txt', 'text/plain', 'Text'],
    ['notes.pdf', 'text/plain', 'Text'],
    ['data.json', 'application/json', 'JSON'],
    ['README.md', '', 'Markdown'],
    ['archive.zip', 'application/zip', 'File'],
    ['README', '', 'File'],
  ])('names %s (%s) as %s', (name, mediaType, label) => {
    expect(chatFileUtils.kindOf({ name, mediaType }).label).toBe(label);
  });

  it('only shows a thumbnail for images', () => {
    expect(
      chatFileUtils.kindOf({ name: 'a.png', mediaType: 'image/png' }).isImage,
    ).toBe(true);
    expect(
      chatFileUtils.kindOf({ name: 'a.png.pdf', mediaType: 'application/pdf' })
        .isImage,
    ).toBe(false);
  });
});

describe('chatFileUtils.formatSize', () => {
  it.each([
    [0, '0 B'],
    [1023, '1023 B'],
    [1024, '1 KB'],
    [18_400, '18 KB'],
    [1_048_063, '1023 KB'],
    [1_048_576, '1.0 MB'],
    [3_145_728, '3.0 MB'],
  ])('shows %i bytes as %s', (bytes, size) => {
    expect(chatFileUtils.formatSize({ bytes })).toBe(size);
  });
});

describe('chatFileUtils.refusalOf', () => {
  it.each([
    ['report.pdf', 'application/pdf', null],
    ['leads.csv', 'text/csv', null],
    ['leads.csv', 'application/vnd.ms-excel', null],
    ['notes.md', '', null],
    ['notes.txt', '', null],
    ['data.json', 'application/octet-stream', null],
    ['logo.svg', 'image/svg+xml', 'type'],
    ['photo.heic', 'image/heic', 'type'],
    ['photo.png', 'image/heic', 'type'],
    ['archive.zip', 'application/zip', 'type'],
    ['unknown', '', 'type'],
    ['x.constructor', '', 'type'],
    ['x.__proto__', '', 'type'],
    ['x.toString', 'application/octet-stream', 'type'],
  ])('%s (%s) is refused for: %s', (name, type, refusal) => {
    expect(
      chatFileUtils.refusalOf({ file: new File(['a'], name, { type }) }),
    ).toBe(refusal);
  });

  it('refuses a file whose base64 is over the server limit', () => {
    const fits = pdfOfSize(10 * 1024 * 1024 - 1);
    const tooBig = pdfOfSize(10 * 1024 * 1024);

    expect(chatFileUtils.refusalOf({ file: fits })).toBeNull();
    expect(chatFileUtils.refusalOf({ file: tooBig })).toBe('size');
  });
});

function pdfOfSize(bytes: number): File {
  const file = new File(['a'], 'report.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}
