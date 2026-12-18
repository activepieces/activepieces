import { readFileSync } from 'fs';
import { join } from 'path';
import { ApFile, createMockActionContext } from '@activepieces/pieces-framework';
import { PDFDocument, PDFPage, StandardFonts } from 'pdf-lib';
import { addImageToPdf } from '../src/lib/actions/add-image-to-pdf';
import { extractText as extractTextAction } from '../src/lib/actions/extract-text';
import { pageRangeToIndexes } from '../src/lib/actions/extract-pdf-pages';
import { imageToPdf } from '../src/lib/actions/image-to-pdf';

async function createTestPdf(pageCount = 1, textPerPage?: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([595, 842]);
    const text = textPerPage?.[i] ?? `Page ${i + 1}`;
    page.drawText(text, { x: 50, y: 800, size: 12, font });
  }
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

function loadFixturePdf(): Buffer {
  return readFileSync(join(__dirname, 'data', '05-versions-space.pdf'));
}

function decodeIntoSharedPool(bytes: Buffer): Buffer {
  Buffer.from('occupies the start of the pool');
  const pooled = Buffer.from(bytes.toString('base64'), 'base64');
  expect(pooled.byteOffset).toBeGreaterThan(0);
  expect(pooled.buffer.byteLength).toBeGreaterThan(pooled.length);
  return pooled;
}

function createJpegRotated90(): Buffer {
  const startOfImage = [0xff, 0xd8];
  const exifSegment = [
    0xff, 0xe1, 0x00, 0x22,
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ];
  const frame40x20 = [
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x14, 0x00, 0x28, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
  ];
  const endOfImage = [0xff, 0xd9];
  return Buffer.from([...startOfImage, ...exifSegment, ...frame40x20, ...endOfImage]);
}

function makeFileProperty(buffer: Buffer, filename = 'test.pdf') {
  return {
    filename,
    extension: 'pdf',
    data: buffer,
  };
}

function createMockContext(propsValue: Record<string, unknown>) {
  const writtenFiles: Array<{ data: Buffer; fileName: string }> = [];
  return {
    propsValue,
    files: {
      write: async (params: { data: Buffer; fileName: string }) => {
        writtenFiles.push(params);
        return `file:///${params.fileName}`;
      },
    },
    auth: {},
    store: {} as any,
    connections: {} as any,
    tags: [] as any,
    server: {} as any,
    run: {} as any,
    generateResumeUrl: (() => '') as any,
    writtenFiles,
  };
}

describe('pageRangeToIndexes', () => {
  test('should throw error if start more than end', () => {
    expect(() => pageRangeToIndexes(5, 3, 10)).toThrow();
  });

  test('should throw error on start 0', () => {
    expect(() => pageRangeToIndexes(0, 10, 10)).toThrow();
  });

  test('should throw error on end 0', () => {
    expect(() => pageRangeToIndexes(0, 10, 10)).toThrow();
  });

  test('should throw error if start more than total pages', () => {
    expect(() => pageRangeToIndexes(10, 10, 5)).toThrow();
  });

  test('should throw error if end more than total pages', () => {
    expect(() => pageRangeToIndexes(1, 11, 5)).toThrow();
  });

  test('should throw error start negative when end positive', () => {
    expect(() => pageRangeToIndexes(-1, 4, 10)).toThrow();
  });

  test('should succeed with positive range', () => {
    expect(pageRangeToIndexes(1, 4, 10)).toStrictEqual([0, 1, 2, 3]);
  });

  test('should succeed with positive range of 1 value', () => {
    expect(pageRangeToIndexes(5, 5, 10)).toStrictEqual([4]);
  });

  test('should succeed with negative range', () => {
    expect(pageRangeToIndexes(-4, -1, 10)).toStrictEqual([6, 7, 8, 9]);
  });

  test('should succeed with negative range of 1 value', () => {
    expect(pageRangeToIndexes(-5, -5, 10)).toStrictEqual([5]);
  });
});

describe('extractText', () => {
  test('should extract text from a PDF', async () => {
    const { extractText } = await import('../src/lib/actions/extract-text');
    // pdf-parse bundles an old pdf.js that can't parse pdf-lib output,
    // so we use a known-good fixture file
    const pdfBuffer = loadFixturePdf();
    const ctx = createMockContext({ file: makeFileProperty(pdfBuffer) });

    const result = await extractText.run(ctx as any);

    expect(typeof result).toBe('string');
    expect((result as string).length).toBeGreaterThan(0);
  });

  test('should extract text from a small PDF decoded from base64', async () => {
    const pdf = decodeIntoSharedPool(await createTestPdf(1, ['Small PDF']));
    const context = createMockActionContext<typeof extractTextAction.props>({
      propsValue: { file: new ApFile('small.pdf', pdf, 'pdf') },
    });

    const result = await extractTextAction.run(context);

    expect(result).toBe('Small PDF');
  });
});

describe('addImageToPdf', () => {
  test('should add a small JPEG decoded from base64', async () => {
    const context = createMockActionContext<typeof addImageToPdf.props>({
      propsValue: {
        file: new ApFile('document.pdf', await createTestPdf(), 'pdf'),
        imageItems: [
          {
            imageFile: new ApFile('photo.jpg', decodeIntoSharedPool(createJpegRotated90()), 'jpg'),
            applyToAllPages: false,
            pageNumber: 1,
            distanceFromLeft: 50,
            distanceFromTop: 50,
            scale: 1,
          },
        ],
      },
    });

    const result = await addImageToPdf.run(context);

    expect(result).toBe('test-file-url');
  });
});

describe('imageToPdf', () => {
  test.each([
    { source: 'its own memory', toData: (jpeg: Buffer) => Buffer.from(new Uint8Array(jpeg).buffer) },
    { source: 'the shared pool', toData: decodeIntoSharedPool },
  ])('should apply the EXIF rotation of a JPEG stored in $source', async ({ toData }) => {
    const drawImage = vi.spyOn(PDFPage.prototype, 'drawImage');
    const context = createMockActionContext<typeof imageToPdf.props>({
      propsValue: { image: new ApFile('photo.jpg', toData(createJpegRotated90()), 'jpg') },
    });

    try {
      await imageToPdf.run(context);

      expect(drawImage.mock.calls[0][1]?.rotate?.angle).toBe(-90);
    } finally {
      drawImage.mockRestore();
    }
  });
});

describe('pdfPageCount', () => {
  test('should return correct page count for single page', async () => {
    const { pdfPageCount } = await import('../src/lib/actions/pdf-page-count');
    const pdfBuffer = await createTestPdf(1);
    const ctx = createMockContext({ file: makeFileProperty(pdfBuffer) });

    const result = await pdfPageCount.run(ctx as any);
    expect(result).toBe(1);
  });

  test('should return correct page count for multiple pages', async () => {
    const { pdfPageCount } = await import('../src/lib/actions/pdf-page-count');
    const pdfBuffer = await createTestPdf(5);
    const ctx = createMockContext({ file: makeFileProperty(pdfBuffer) });

    const result = await pdfPageCount.run(ctx as any);
    expect(result).toBe(5);
  });
});

describe('textToPdf', () => {
  test('should create a valid PDF from text', async () => {
    const { textToPdf } = await import('../src/lib/actions/text-to-pdf');
    const ctx = createMockContext({ text: 'Hello PDF World' });

    await textToPdf.run(ctx as any);

    expect(ctx.writtenFiles).toHaveLength(1);
    expect(ctx.writtenFiles[0].fileName).toBe('text.pdf');

    const resultDoc = await PDFDocument.load(ctx.writtenFiles[0].data);
    expect(resultDoc.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  test('should handle multi-line text', async () => {
    const { textToPdf } = await import('../src/lib/actions/text-to-pdf');
    const ctx = createMockContext({ text: 'Line 1\nLine 2\nLine 3' });

    await textToPdf.run(ctx as any);

    expect(ctx.writtenFiles).toHaveLength(1);
    const resultDoc = await PDFDocument.load(ctx.writtenFiles[0].data);
    expect(resultDoc.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});

describe('extractPdfPages', () => {
  test('should extract a single page', async () => {
    const { extractPdfPages } = await import('../src/lib/actions/extract-pdf-pages');
    const pdfBuffer = await createTestPdf(3);
    const ctx = createMockContext({
      file: makeFileProperty(pdfBuffer),
      pageRanges: [{ startPage: 2, endPage: 2 }],
    });

    await extractPdfPages.run(ctx as any);

    expect(ctx.writtenFiles).toHaveLength(1);
    const resultDoc = await PDFDocument.load(ctx.writtenFiles[0].data);
    expect(resultDoc.getPageCount()).toBe(1);
  });

  test('should extract a range of pages', async () => {
    const { extractPdfPages } = await import('../src/lib/actions/extract-pdf-pages');
    const pdfBuffer = await createTestPdf(5);
    const ctx = createMockContext({
      file: makeFileProperty(pdfBuffer),
      pageRanges: [{ startPage: 2, endPage: 4 }],
    });

    await extractPdfPages.run(ctx as any);

    expect(ctx.writtenFiles).toHaveLength(1);
    const resultDoc = await PDFDocument.load(ctx.writtenFiles[0].data);
    expect(resultDoc.getPageCount()).toBe(3);
  });

  test('should extract multiple ranges', async () => {
    const { extractPdfPages } = await import('../src/lib/actions/extract-pdf-pages');
    const pdfBuffer = await createTestPdf(5);
    const ctx = createMockContext({
      file: makeFileProperty(pdfBuffer),
      pageRanges: [
        { startPage: 1, endPage: 1 },
        { startPage: 4, endPage: 5 },
      ],
    });

    await extractPdfPages.run(ctx as any);

    expect(ctx.writtenFiles).toHaveLength(1);
    const resultDoc = await PDFDocument.load(ctx.writtenFiles[0].data);
    expect(resultDoc.getPageCount()).toBe(3);
  });
});

describe('mergePdfs', () => {
  test('should merge two PDFs', async () => {
    const { mergePdfs } = await import('../src/lib/actions/merge-pdfs');
    const pdf1 = await createTestPdf(2);
    const pdf2 = await createTestPdf(3);

    const ctx = createMockContext({
      pdfFiles: [
        { file: makeFileProperty(pdf1) },
        { file: makeFileProperty(pdf2) },
      ],
      outputFileName: 'merged',
    });

    await mergePdfs.run(ctx as any);

    expect(ctx.writtenFiles).toHaveLength(1);
    expect(ctx.writtenFiles[0].fileName).toBe('merged.pdf');
    const resultDoc = await PDFDocument.load(ctx.writtenFiles[0].data);
    expect(resultDoc.getPageCount()).toBe(5);
  });

  test('should throw if fewer than 2 files', async () => {
    const { mergePdfs } = await import('../src/lib/actions/merge-pdfs');
    const pdf1 = await createTestPdf(1);

    const ctx = createMockContext({
      pdfFiles: [{ file: makeFileProperty(pdf1) }],
      outputFileName: 'merged',
    });

    await expect(mergePdfs.run(ctx as any)).rejects.toThrow();
  });
});

describe('addTextToPdf', () => {
  test('should add text to a specific page', async () => {
    const { addTextToPdf } = await import('../src/lib/actions/add-text-to-pdf');
    const pdfBuffer = await createTestPdf(2);

    const ctx = createMockContext({
      file: makeFileProperty(pdfBuffer),
      textItems: [
        {
          text: 'Stamped',
          applyToAllPages: false,
          pageNumber: 1,
          distanceFromLeft: 50,
          distanceFromTop: 100,
          font: StandardFonts.Helvetica,
          fontSize: 12,
          lineSpacing: 1.15,
        },
      ],
    });

    await addTextToPdf.run(ctx as any);

    expect(ctx.writtenFiles).toHaveLength(1);
    expect(ctx.writtenFiles[0].fileName).toContain('stamped_');
    const resultDoc = await PDFDocument.load(ctx.writtenFiles[0].data);
    expect(resultDoc.getPageCount()).toBe(2);
  });

  test('should add text to all pages', async () => {
    const { addTextToPdf } = await import('../src/lib/actions/add-text-to-pdf');
    const pdfBuffer = await createTestPdf(3);

    const ctx = createMockContext({
      file: makeFileProperty(pdfBuffer),
      textItems: [
        {
          text: 'Footer',
          applyToAllPages: true,
          distanceFromLeft: 50,
          distanceFromTop: 800,
          font: StandardFonts.Helvetica,
          fontSize: 10,
          lineSpacing: 1.15,
        },
      ],
    });

    await addTextToPdf.run(ctx as any);

    expect(ctx.writtenFiles).toHaveLength(1);
    const resultDoc = await PDFDocument.load(ctx.writtenFiles[0].data);
    expect(resultDoc.getPageCount()).toBe(3);
  });

  test('should throw on invalid page number', async () => {
    const { addTextToPdf } = await import('../src/lib/actions/add-text-to-pdf');
    const pdfBuffer = await createTestPdf(1);

    const ctx = createMockContext({
      file: makeFileProperty(pdfBuffer),
      textItems: [
        {
          text: 'Out of bounds',
          applyToAllPages: false,
          pageNumber: 5,
          distanceFromLeft: 50,
          distanceFromTop: 100,
          font: StandardFonts.Helvetica,
          fontSize: 12,
        },
      ],
    });

    await expect(addTextToPdf.run(ctx as any)).rejects.toThrow();
  });
});

describe('convertToImage', () => {
  test('should reject files exceeding 16MB', async () => {
    const { convertToImage } = await import('../src/lib/actions/convert-to-image');
    const largeBuffer = Buffer.alloc(17 * 1024 * 1024);
    const ctx = createMockContext({
      file: makeFileProperty(largeBuffer),
      imageOutputType: 'multiple',
    });

    await expect(convertToImage.run(ctx as any)).rejects.toThrow('exceeds the limit');
  });
});
