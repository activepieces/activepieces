/// <reference types="vitest/globals" />

import { WASMagic } from 'wasmagic';
import { checkFileType } from '../src/lib/actions/check-file-type';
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
  });

  describe('from the contents', () => {
    test('rejects contents that are not identified', async () => {
      vi.spyOn(WASMagic.prototype, 'detect').mockReturnValueOnce('application/octet-stream');
      const result = await runCheck({ fileName: 'data.csv', extension: 'csv', mimeTypes: ['text/csv'] });
      expect(result).toEqual({ extension: { mimeType: 'text/csv', matched: true }, content: { mimeType: 'application/octet-stream', matched: false } });
    });

    test('reports null when detection fails', async () => {
      vi.spyOn(WASMagic.prototype, 'detect').mockImplementationOnce(() => {
        throw new Error('Aborted');
      });
      const result = await runCheck({ fileName: 'invoice.pdf', extension: 'pdf', mimeTypes: ['application/pdf'] });
      expect(result).toEqual({ extension: { mimeType: 'application/pdf', matched: true }, content: { mimeType: null, matched: null } });
    });

    test('matches under an alias and reports the detected name', async () => {
      vi.spyOn(WASMagic.prototype, 'detect').mockReturnValueOnce('image/vnd.microsoft.icon');
      const result = await runCheck({ fileName: 'favicon.ico', extension: 'ico', mimeTypes: ['image/x-icon'] });
      expect(result.content).toEqual({ mimeType: 'image/vnd.microsoft.icon', matched: true });
    });

    test('matches text/xml as application/xml', async () => {
      vi.spyOn(WASMagic.prototype, 'detect').mockReturnValueOnce('text/xml');
      const result = await runCheck({ fileName: 'data.xml', extension: 'xml', mimeTypes: ['application/xml'] });
      expect(result.content).toEqual({ mimeType: 'text/xml', matched: true });
    });

    test('reports the detected name when the contents are not an expected type', async () => {
      vi.spyOn(WASMagic.prototype, 'detect').mockReturnValueOnce('application/vnd.microsoft.portable-executable');
      const result = await runCheck({ fileName: 'data.csv', extension: 'csv', mimeTypes: ['text/csv'] });
      expect(result).toEqual({ extension: { mimeType: 'text/csv', matched: true }, content: { mimeType: 'application/vnd.microsoft.portable-executable', matched: false } });
    });

    test('rejects plain text when a more specific text format is expected', async () => {
      vi.spyOn(WASMagic.prototype, 'detect').mockReturnValueOnce('text/plain');
      const result = await runCheck({ fileName: 'style.css', extension: 'css', mimeTypes: ['text/css'] });
      expect(result.content).toEqual({ mimeType: 'text/plain', matched: false });
    });

    test('matches the contents even when the extension is missing', async () => {
      vi.spyOn(WASMagic.prototype, 'detect').mockReturnValueOnce('application/pdf');
      const result = await runCheck({ fileName: 'invoice', extension: undefined, mimeTypes: ['application/pdf'] });
      expect(result).toEqual({ extension: { mimeType: null, matched: null }, content: { mimeType: 'application/pdf', matched: true } });
    });
  });

  describe('with the real detector', () => {
    test('identifies a real PDF', async () => {
      const result = await runCheck({ fileName: 'invoice.pdf', extension: 'pdf', data: Buffer.from('%PDF-1.7\n'), mimeTypes: ['application/pdf'] });
      expect(result).toEqual({ extension: { mimeType: 'application/pdf', matched: true }, content: { mimeType: 'application/pdf', matched: true } });
    });

    test('rejects a Windows executable renamed to .pdf', async () => {
      const dosHeader = Buffer.alloc(64);
      dosHeader.write('MZ');
      dosHeader.writeUInt32LE(64, 0x3c);
      const coffHeader = Buffer.alloc(20);
      coffHeader.writeUInt16LE(0x14c, 0);
      coffHeader.writeUInt16LE(0xe0, 16);
      coffHeader.writeUInt16LE(0x102, 18);
      const optionalHeader = Buffer.alloc(0xe0);
      optionalHeader.writeUInt16LE(0x10b, 0);
      const executable = Buffer.concat([dosHeader, Buffer.from('PE\0\0', 'latin1'), coffHeader, optionalHeader]);
      const result = await runCheck({ fileName: 'invoice.pdf', extension: 'pdf', data: executable, mimeTypes: ['application/pdf'] });
      expect(result.content).toEqual({ mimeType: 'application/vnd.microsoft.portable-executable', matched: false });
    });

    test('rejects an HTML page renamed to .pdf', async () => {
      const html = Buffer.from('<!DOCTYPE html>\n<html><head><title>Statement</title></head><body><p>Balance</p></body></html>\n');
      const result = await runCheck({ fileName: 'invoice.pdf', extension: 'pdf', data: html, mimeTypes: ['application/pdf'] });
      expect(result.content).toEqual({ mimeType: 'text/html', matched: false });
    });

    test('identifies a real CSV', async () => {
      const csv = Buffer.from('date,description,amount\n2026-06-01,Transfer,10.50\n2026-06-02,Transfer,21.00\n2026-06-03,Transfer,31.50\n');
      const result = await runCheck({ fileName: 'data.csv', extension: 'csv', data: csv, mimeTypes: ['text/csv'] });
      expect(result.content).toEqual({ mimeType: 'text/csv', matched: true });
    });

    test('rejects an empty file', async () => {
      const result = await runCheck({ fileName: 'invoice.pdf', extension: 'pdf', data: Buffer.from(''), mimeTypes: ['application/pdf'] });
      expect(result.content).toEqual({ mimeType: 'application/x-empty', matched: false });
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
