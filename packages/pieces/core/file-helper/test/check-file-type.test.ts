/// <reference types="vitest/globals" />

import mime from 'mime-types';
import { detectCfbf } from '@file-type/cfbf';
import { FileTypeParser } from 'file-type';
import { checkFileType } from '../src/lib/actions/check-file-type';
import { predefinedMimeTypes } from '../src/lib/common/mimeTypes';
import { createMockActionContext, ApFile } from '@activepieces/pieces-framework';

describe('checkFileType', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('from the extension', () => {
    test('matches correct MIME type', async () => {
      const result = await runCheck({ fileName: 'photo.png', extension: 'png', mimeTypes: ['image/png', 'image/jpeg'] });
      expect(result).toMatchObject({ extension: { mimeType: 'image/png', matched: true } });
    });

    test('matches a single selected MIME type', async () => {
      const result = await runCheck({ fileName: 'photo.png', extension: 'png', mimeTypes: ['image/png'] });
      expect(result).toMatchObject({ extension: { mimeType: 'image/png', matched: true } });
    });

    test('does not match a different single MIME type', async () => {
      const result = await runCheck({ fileName: 'photo.png', extension: 'png', mimeTypes: ['image/jpeg'] });
      expect(result).toMatchObject({ extension: { mimeType: 'image/png', matched: false } });
    });

    test('does not match incorrect MIME type', async () => {
      const result = await runCheck({ fileName: 'doc.pdf', extension: 'pdf', mimeTypes: ['image/png', 'image/jpeg'] });
      expect(result).toMatchObject({ extension: { mimeType: 'application/pdf', matched: false } });
    });

    test('reports null without an extension', async () => {
      const result = await runCheck({ fileName: 'invoice', extension: undefined, mimeTypes: ['application/pdf'] });
      expect(result).toMatchObject({ extension: { mimeType: null, matched: null } });
    });

    test('reports null for an unrecognised extension', async () => {
      const result = await runCheck({ fileName: 'invoice.unknownext', extension: 'unknownext', mimeTypes: ['application/pdf'] });
      expect(result).toMatchObject({ extension: { mimeType: null, matched: null } });
    });

    test('every expected file type option can be matched by some extension', () => {
      const reachable = new Set(Object.keys(mime.types).map((extension) => mime.lookup(extension)));
      const unreachable = predefinedMimeTypes.filter((option) => !reachable.has(option.value));
      expect(unreachable).toEqual([]);
    });
  });

  describe('from the contents', () => {
    test('reports null when the contents are not identified', async () => {
      vi.spyOn(FileTypeParser.prototype, 'fromBuffer').mockResolvedValueOnce(undefined);
      const result = await runCheck({ fileName: 'data.csv', extension: 'csv', mimeTypes: ['text/csv'] });
      expect(result).toEqual({ extension: { mimeType: 'text/csv', matched: true }, content: { mimeType: null, matched: null } });
    });

    test('reports null when detection fails', async () => {
      vi.spyOn(FileTypeParser.prototype, 'fromBuffer').mockRejectedValueOnce(new RangeError('Array buffer allocation failed'));
      const result = await runCheck({ fileName: 'invoice.pdf', extension: 'pdf', mimeTypes: ['application/pdf'] });
      expect(result).toEqual({ extension: { mimeType: 'application/pdf', matched: true }, content: { mimeType: null, matched: null } });
    });

    test('matches under the mime-types name and reports the selected spelling', async () => {
      vi.spyOn(FileTypeParser.prototype, 'fromBuffer').mockResolvedValueOnce({ ext: 'flac', mime: 'audio/flac' });
      const result = await runCheck({ fileName: 'song.flac', extension: 'flac', mimeTypes: ['audio/x-flac'] });
      expect(result).toEqual({ extension: { mimeType: 'audio/x-flac', matched: true }, content: { mimeType: 'audio/x-flac', matched: true } });
    });

    test('matches under the file-type name when mime-types maps the extension to another format', async () => {
      vi.spyOn(FileTypeParser.prototype, 'fromBuffer').mockResolvedValueOnce({ ext: 'mts', mime: 'video/mp2t' });
      const result = await runCheck({ fileName: 'clip.ts', extension: 'ts', mimeTypes: ['video/mp2t'] });
      expect(result).toEqual({ extension: { mimeType: 'video/mp2t', matched: true }, content: { mimeType: 'video/mp2t', matched: true } });
    });

    test('reports the file-type name when the contents are not an expected type', async () => {
      vi.spyOn(FileTypeParser.prototype, 'fromBuffer').mockResolvedValueOnce({ ext: 'exe', mime: 'application/x-msdownload' });
      const result = await runCheck({ fileName: 'data.csv', extension: 'csv', mimeTypes: ['text/csv'] });
      expect(result).toEqual({ extension: { mimeType: 'text/csv', matched: true }, content: { mimeType: 'application/x-msdownload', matched: false } });
    });

    test('matches the contents even when the extension is missing', async () => {
      vi.spyOn(FileTypeParser.prototype, 'fromBuffer').mockResolvedValueOnce({ ext: 'pdf', mime: 'application/pdf' });
      const result = await runCheck({ fileName: 'invoice', extension: undefined, mimeTypes: ['application/pdf'] });
      expect(result).toEqual({ extension: { mimeType: null, matched: null }, content: { mimeType: 'application/pdf', matched: true } });
    });
  });

  describe('with the real detectors', () => {
    test('identifies a real PDF', async () => {
      const result = await runCheck({ fileName: 'invoice.pdf', extension: 'pdf', data: Buffer.from('%PDF-1.7'), mimeTypes: ['application/pdf'] });
      expect(result).toEqual({ extension: { mimeType: 'application/pdf', matched: true }, content: { mimeType: 'application/pdf', matched: true } });
    });

    test('rejects a Windows executable renamed to .pdf', async () => {
      const result = await runCheck({ fileName: 'invoice.pdf', extension: 'pdf', data: Buffer.from('MZ'), mimeTypes: ['application/pdf'] });
      expect(result).toEqual({ extension: { mimeType: 'application/pdf', matched: true }, content: { mimeType: 'application/x-msdownload', matched: false } });
    });

    test('consults the legacy Office detector', async () => {
      const detect = vi.spyOn(detectCfbf, 'detect');
      await runCheck({ fileName: 'report.xls', extension: 'xls', data: Buffer.from('not an office file'), mimeTypes: ['application/vnd.ms-excel'] });
      expect(detect).toHaveBeenCalled();
    });
  });
});

async function runCheck({ fileName, extension, data = Buffer.from(''), mimeTypes }: {
  fileName: string;
  extension: string | undefined;
  data?: Buffer;
  mimeTypes: string[];
}) {
  const ctx = createMockActionContext({
    propsValue: {
      file: new ApFile(fileName, data, extension),
      mimeTypes,
    },
  });
  return checkFileType.run(ctx);
}
