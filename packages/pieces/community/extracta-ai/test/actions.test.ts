import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { extractaAi } from '../src/index';
import { extractaHelpers } from '../src/lib/common/client';
import { extractFileData } from '../src/lib/actions/extract-file-data';
import { getExtraction } from '../src/lib/actions/get-extraction';
import { getExtractionResults } from '../src/lib/actions/get-extraction-results';
import { updateExtraction } from '../src/lib/actions/update-extraction';
import { uploadFile } from '../src/lib/actions/upload-file';

const PDF_BASE64 = Buffer.from('%PDF-1.4 test').toString('base64');

function mockVendor(bodies: Record<string, unknown>) {
  return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req: HttpRequest) => {
    const path = Object.keys(bodies).find((key) => req.url.endsWith(key));
    return { status: 200, headers: {}, body: path ? bodies[path] : {} };
  });
}

function runAction({ action, propsValue }: { action: { run: unknown }; propsValue: Record<string, unknown> }): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  const runFn = action.run;
  if (typeof runFn !== 'function') {
    throw new Error('action has no run');
  }
  return Promise.resolve(Reflect.apply(runFn, action, [{ ...base, propsValue, auth: { secret_text: 'k' } }]));
}

function sentText(body: unknown): string {
  if (typeof body === 'object' && body !== null && 'getBuffer' in body && typeof body.getBuffer === 'function') {
    return String(body.getBuffer());
  }
  throw new Error('request body is not multipart');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('piece registration', () => {
  it('registers every action and trigger', () => {
    expect(Object.keys(extractaAi.actions()).sort()).toEqual(
      [
        'create_extraction',
        'custom_api_call',
        'delete_extraction',
        'extract_file_data',
        'get_credits',
        'get_extraction',
        'get_extraction_results',
        'update_extraction',
        'upload_file',
      ].sort()
    );
    expect(Object.keys(extractaAi.triggers()).sort()).toEqual(['extraction_failed', 'new_document_processed']);
  });
});

describe('file type', () => {
  it('detects the type from the content when the name has no extension', () => {
    expect(extractaHelpers.mimeTypeFor({ filename: 'unknown', base64: PDF_BASE64 })).toBe('application/pdf');
  });

  it('still refuses an unsupported extension and lists tif as supported', () => {
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'file.bin', base64: Buffer.from('hello').toString('base64') })).toThrow(/tiff, tif, bmp/);
    expect(extractaHelpers.mimeTypeFor({ filename: 'scan.tif', base64: PDF_BASE64 })).toBe('image/tiff');
  });

  it('reads the content when the extension is not a known type', () => {
    expect(extractaHelpers.mimeTypeFor({ filename: 'invoice.v2', base64: PDF_BASE64 })).toBe('application/pdf');
    expect(extractaHelpers.mimeTypeFor({ filename: 'scan', extension: 'bin', base64: PDF_BASE64 })).toBe('application/pdf');
  });

  it('labels a ZIP as Word only when it holds a Word document', () => {
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('xl/workbook.xml')]).toString('base64');
    const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('word/document.xml')]).toString('base64');
    const keywords = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('keyword/list.txt')]).toString('base64');
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'archive', base64: keywords })).toThrow('does not support');
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'book', base64: zip })).toThrow('does not support');
    expect(extractaHelpers.mimeTypeFor({ filename: 'letter', base64: docx })).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  });

  it('recognises every supported signature', () => {
    const file = ({ bytes, tail = '' }: { bytes: number[]; tail?: string }) => Buffer.concat([Buffer.from(bytes), Buffer.from(tail, 'utf16le')]).toString('base64');
    expect(extractaHelpers.mimeTypeFor({ filename: 'a', base64: file({ bytes: [0x89, 0x50, 0x4e, 0x47] }) })).toBe('image/png');
    expect(extractaHelpers.mimeTypeFor({ filename: 'a', base64: file({ bytes: [0xff, 0xd8, 0xff, 0xe0] }) })).toBe('image/jpeg');
    expect(extractaHelpers.mimeTypeFor({ filename: 'a', base64: file({ bytes: [0x49, 0x49, 0x2a, 0x00] }) })).toBe('image/tiff');
    expect(extractaHelpers.mimeTypeFor({ filename: 'a', base64: file({ bytes: [0x4d, 0x4d, 0x00, 0x2a] }) })).toBe('image/tiff');
    expect(extractaHelpers.mimeTypeFor({ filename: 'a', base64: file({ bytes: [0x42, 0x4d, 0x3a, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00] }) })).toBe('image/bmp');
    expect(extractaHelpers.mimeTypeFor({ filename: 'a', base64: file({ bytes: [0xd0, 0xcf, 0x11, 0xe0], tail: 'WordDocument' }) })).toBe('application/msword');
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'a', base64: file({ bytes: [0xd0, 0xcf, 0x11, 0xe0], tail: 'Workbook' }) })).toThrow('does not support');
  });

  it('adds the detected extension to the uploaded file name', () => {
    const sent = sentText(extractaHelpers.buildUploadForm({ file: { filename: 'scan.', base64: PDF_BASE64 }, extractionId: 'e1' }));
    expect(sent).toContain('filename="scan.pdf"');
  });

  it('names the uploaded file with its type in every case', () => {
    const nameOf = (file: { filename: string; extension?: string; base64: string }) => {
      const match = sentText(extractaHelpers.buildUploadForm({ file, extractionId: 'e1' })).match(/filename="([^"]+)"/);
      return match ? match[1] : undefined;
    };
    expect(nameOf({ filename: 'unknown', extension: 'pdf', base64: PDF_BASE64 })).toBe('unknown.pdf');
    expect(nameOf({ filename: 'unknown.bin', base64: PDF_BASE64 })).toBe('unknown.pdf');
    expect(nameOf({ filename: 'scan..', base64: PDF_BASE64 })).toBe('scan.pdf');
    expect(nameOf({ filename: 'invoice.v2', base64: PDF_BASE64 })).toBe('invoice.v2.pdf');
    expect(nameOf({ filename: 'photo.jpeg', extension: 'jpg', base64: PDF_BASE64 })).toBe('photo.jpeg');
    expect(nameOf({ filename: 'scan.pdf.', base64: PDF_BASE64 })).toBe('scan.pdf');
    expect(nameOf({ filename: '.pdf', base64: PDF_BASE64 })).toBe('file.pdf');
  });

  it('does not take text starting with BM for a bitmap, and reads BigTIFF', () => {
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'note', base64: Buffer.from('BMW invoice 2024').toString('base64') })).toThrow('does not support');
    expect(extractaHelpers.mimeTypeFor({ filename: 'scan', base64: Buffer.from([0x49, 0x49, 0x2b, 0x00, 0x08, 0x00]).toString('base64') })).toBe('image/tiff');
  });

  it('reads Extract File Data row types in any letter case', () => {
    expect(extractaHelpers.toFieldDefinition({ key: 'a', description: 'd', type: 'Object', objectProperties: [{ key: 'b', description: 'd', type: 'string', example: 'x' }] })).toMatchObject({ type: 'object', properties: [{ key: 'b' }] });
  });

  it('refuses a nameless file whose content is not a supported type', () => {
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'unknown', base64: Buffer.from('hello').toString('base64') })).toThrow('does not support');
  });
});

describe('field types', () => {
  it('reads Object and Array in any case', () => {
    const [field] = extractaHelpers.validateFieldList({
      value: [{ key: 'o', type: 'Object', properties: [{ key: 'a', description: 'A' }] }],
      path: 'fields',
      depth: 1,
    });
    expect(field.type).toBe('object');
    expect(field.properties?.[0].key).toBe('a');
  });
});

describe('extract file data', () => {
  it('creates the extraction, then uploads the file to it', async () => {
    const spy = mockVendor({
      '/createExtraction': { status: 'created', extractionId: 'e1' },
      '/uploadFiles': { status: 'uploaded', extractionId: 'e1', batchId: 'b1', files: [{ fileId: 'f1', fileName: 'a.pdf' }] },
    });
    const result = await runAction({ action: extractFileData, propsValue: {
        file: { filename: 'a.pdf', extension: 'pdf', base64: PDF_BASE64 },
        name: 'Invoices',
        language: 'English',
        fields: [{ key: 'total', description: 'Total', type: 'string', example: '10' }],
      },
    });
    expect(spy.mock.calls.map(([req]) => [req.method, req.url])).toEqual([
      [HttpMethod.POST, 'https://api.extracta.ai/api/v1/createExtraction'],
      [HttpMethod.POST, 'https://api.extracta.ai/api/v1/uploadFiles'],
    ]);
    expect(result).toMatchObject({ extractionId: 'e1', batchId: 'b1', files: [{ fileId: 'f1', fileName: 'a.pdf' }] });
  });
});

describe('upload file', () => {
  it('uploads a nameless PDF and trims the extraction ID', async () => {
    const spy = mockVendor({ '/uploadFiles': { status: 'uploaded', batchId: 'b1' } });
    await runAction({ action: uploadFile, propsValue: { file: { filename: 'unknown', base64: PDF_BASE64 }, extractionId: ' e1\n' } });
    const [req] = spy.mock.calls[0];
    expect(req.method).toBe(HttpMethod.POST);
    expect(req.url).toBe('https://api.extracta.ai/api/v1/uploadFiles');
    const sent = sentText(req.body);
    expect(sent).toContain('filename="unknown.pdf"');
    expect(sent).toContain('Content-Type: application/pdf');
    expect(sent).toMatch(/name="extractionId"\r\n\r\ne1\r\n/);
  });
});

describe('get extraction results', () => {
  it('sends trimmed IDs once when not waiting', async () => {
    const spy = mockVendor({ '/getBatchResults': { status: 'processed', files: [] } });
    const result = await runAction({ action: getExtractionResults, propsValue: { extractionId: ' e1 ', batchId: 'b1\n', waitForCompletion: false } });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].method).toBe(HttpMethod.POST);
    expect(spy.mock.calls[0][0].body).toEqual({ extractionId: 'e1', batchId: 'b1' });
    expect(result).toEqual({ status: 'processed', files: [] });
  });
});

describe('get extraction', () => {
  it('reads the extraction by its trimmed ID', async () => {
    const spy = mockVendor({ '/viewExtraction': { extractionDetails: { name: 'Invoices', fields: [] } } });
    const result = await runAction({ action: getExtraction, propsValue: { extractionId: ' e1\n' } });
    expect(spy.mock.calls[0][0].method).toBe(HttpMethod.POST);
    expect(spy.mock.calls[0][0].url).toBe('https://api.extracta.ai/api/v1/viewExtraction');
    expect(spy.mock.calls[0][0].body).toEqual({ extractionId: 'e1' });
    expect(result).toMatchObject({ extractionId: 'e1' });
  });
});

describe('update extraction', () => {
  it('updates the extraction by its trimmed ID', async () => {
    const spy = mockVendor({ '/updateExtraction': { status: 'updated', extractionId: 'e1' } });
    await runAction({ action: updateExtraction, propsValue: { extractionId: ' e1\n', name: 'Renamed' } });
    const [req] = spy.mock.calls[0];
    expect(req.method).toBe(HttpMethod.PATCH);
    expect(req.body).toEqual({ extractionId: 'e1', extractionDetails: { name: 'Renamed' } });
  });
});
