import { describe, expect, it, vi } from 'vitest';

import { fileUtils } from '@/app/routes/chat-with-ai/lib/file-utils';

vi.mock('i18next', () => ({ t: (key: string) => key }));

describe('fileUtils.kindOf', () => {
  it.each([
    ['photo.PNG', 'image/png', 'Image'],
    ['photo.webp', '', 'Image'],
    ['report.pdf', 'application/octet-stream', 'PDF'],
    ['leads.csv', 'text/csv', 'CSV'],
    ['notes.pdf', 'text/plain', 'File'],
    ['archive.zip', 'application/zip', 'File'],
    ['README', '', 'File'],
  ])('names %s (%s) as %s', (name, mediaType, label) => {
    expect(fileUtils.kindOf({ name, mediaType }).label).toBe(label);
  });

  it('only shows a thumbnail for images', () => {
    expect(
      fileUtils.kindOf({ name: 'a.png', mediaType: 'image/png' }).isImage,
    ).toBe(true);
    expect(
      fileUtils.kindOf({ name: 'a.png.pdf', mediaType: 'application/pdf' })
        .isImage,
    ).toBe(false);
  });
});

describe('fileUtils.formatSize', () => {
  it.each([
    [0, '0 B'],
    [1023, '1023 B'],
    [1024, '1 KB'],
    [18_400, '18 KB'],
    [1_048_063, '1023 KB'],
    [1_048_576, '1.0 MB'],
    [3_145_728, '3.0 MB'],
  ])('shows %i bytes as %s', (bytes, size) => {
    expect(fileUtils.formatSize({ bytes })).toBe(size);
  });
});

describe('fileUtils.canAttach', () => {
  it.each([
    ['report.pdf', 'application/pdf', true],
    ['leads.csv', 'text/csv', true],
    ['archive.zip', 'application/zip', false],
    ['unknown', '', false],
  ])('%s (%s) can be attached: %s', (name, type, expected) => {
    expect(fileUtils.canAttach({ file: new File(['a'], name, { type }) })).toBe(
      expected,
    );
  });
});
