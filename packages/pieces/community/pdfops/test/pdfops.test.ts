import { HttpError, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { ApFile, AppConnectionType } from '@activepieces/pieces-framework';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { createInvoice } from '../src/lib/actions/create-invoice';
import { extractPages } from '../src/lib/actions/extract-pages';
import { extractText } from '../src/lib/actions/extract-text';
import { fillPdfForm } from '../src/lib/actions/fill-pdf-form';
import { getFormFields } from '../src/lib/actions/get-form-fields';
import { htmlToPdf } from '../src/lib/actions/html-to-pdf';
import { mergePdfs } from '../src/lib/actions/merge-pdfs';
import { officeToPdf } from '../src/lib/actions/office-to-pdf';
import { parseInvoice } from '../src/lib/actions/parse-invoice';
import { splitPdf } from '../src/lib/actions/split-pdf';
import { pdfopsAuth } from '../src/lib/auth';

const PDF = Buffer.from('%PDF-1.7 test');
const pdfFile = (name = 'form.pdf') => new ApFile(name, PDF);

let send: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	send = vi.spyOn(httpClient, 'sendRequest');
});

afterEach(() => {
	vi.restoreAllMocks();
});

function reply(body: Buffer | object, contentType = 'application/pdf') {
	return { status: 200, headers: { 'content-type': contentType }, body: Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body)) };
}

function failure(status: number, body: object) {
	return new HttpError(undefined, { status, responseBody: Buffer.from(JSON.stringify(body)) });
}

function run({ action, propsValue }: { action: { run: (context: never) => Promise<unknown> }; propsValue: Record<string, unknown> }) {
	const written: { fileName: string; size: number }[] = [];
	const base = createMockActionContext({ propsValue: {} });
	const context = {
		...base,
		propsValue,
		auth: { type: AppConnectionType.SECRET_TEXT, secret_text: ' key_123 ' },
		files: {
			...base.files,
			write: async ({ fileName, data }: { fileName: string; data: Buffer }) => {
				written.push({ fileName, size: data.byteLength });
				return `file://${fileName}`;
			},
		},
	};
	return { result: Reflect.apply(action.run, action, [context]) as Promise<unknown>, written };
}

function sent(call = 0) {
	const request = send.mock.calls[call][0] as { method: HttpMethod; url: string; headers: Record<string, string>; body: unknown; responseType: string };
	return request;
}

describe('auth validate', () => {
	const validate = (auth: string) => pdfopsAuth.validate?.({ auth, server: { apiUrl: '', publicUrl: '', token: '' } } as never);

	it('accepts a key that GET /api/usage answers', async () => {
		send.mockResolvedValueOnce(reply({ tier: 'free' }, 'application/json'));
		await expect(validate(' key_123 ')).resolves.toEqual({ valid: true });
		expect(sent()).toMatchObject({ method: HttpMethod.GET, url: 'https://pdfops.dev/api/usage' });
		expect(sent().headers).toMatchObject({ 'X-API-Key': 'key_123', 'X-Pdfops-Client': 'activepieces' });
	});

	it('rejects a key the API answers 401 for, with a readable message', async () => {
		send.mockRejectedValueOnce(failure(401, { error: 'invalid_api_key', details: 'Unknown API key' }));
		const result = await validate('bad');
		expect(result).toMatchObject({ valid: false });
		expect(JSON.stringify(result)).toContain('invalid_api_key');
		expect(JSON.stringify(result)).toContain('https://pdfops.dev/pricing');
	});

	it('does not reject a key because of a server or network problem', async () => {
		send.mockRejectedValueOnce(failure(503, { error: 'unavailable', details: 'try later' }));
		await expect(validate('key')).resolves.toEqual({ valid: true });
		send.mockRejectedValueOnce(new Error('fetch failed'));
		await expect(validate('key')).resolves.toEqual({ valid: true });
	});

	it('rejects an empty key without calling the API', async () => {
		await expect(validate('  ')).resolves.toMatchObject({ valid: false });
		expect(send).not.toHaveBeenCalled();
	});
});

describe('Fill PDF Form', () => {
	it('posts multipart with the file, stringified fields and flatten, and writes the PDF', async () => {
		send.mockResolvedValueOnce(reply(Buffer.from('%PDF-filled')));
		const { result, written } = run({
			action: fillPdfForm,
			propsValue: { file: pdfFile(), fields: { Name: 'Ada', Agree: true, Age: 36, Skip: null }, flatten: true },
		});
		await expect(result).resolves.toEqual({ file: 'file://form-filled.pdf', file_name: 'form-filled.pdf', size_bytes: 11 });
		expect(written).toEqual([{ fileName: 'form-filled.pdf', size: 11 }]);
		const request = sent();
		expect(request).toMatchObject({ method: HttpMethod.POST, url: 'https://pdfops.dev/api/fill-form', responseType: 'arraybuffer' });
		expect(request.headers).toMatchObject({ 'X-API-Key': 'key_123', 'X-Pdfops-Client': 'activepieces' });
		const form = request.body as FormData;
		expect((form.get('pdf') as File).name).toBe('form.pdf');
		expect(JSON.parse(String(form.get('fields')))).toEqual({ Name: 'Ada', Agree: 'true', Age: '36' });
		expect(form.get('flatten')).toBe('true');
	});

	it('sends pdf_url instead of pdf when a link is given', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		const { result } = run({ action: fillPdfForm, propsValue: { pdfUrl: 'https://example.com/a/w9.pdf', fields: { A: 'b' } } });
		await expect(result).resolves.toMatchObject({ file_name: 'w9-filled.pdf' });
		const form = sent().body as FormData;
		expect(form.get('pdf_url')).toBe('https://example.com/a/w9.pdf');
		expect(form.get('pdf')).toBeNull();
		expect(form.get('flatten')).toBe('false');
	});

	it('refuses both inputs, no input, a non-https link and an oversized upload before calling the API', async () => {
		const fields = { A: 'b' };
		await expect(run({ action: fillPdfForm, propsValue: { file: pdfFile(), pdfUrl: 'https://x.io/a.pdf', fields } }).result).rejects.toThrow('not both');
		await expect(run({ action: fillPdfForm, propsValue: { fields } }).result).rejects.toThrow('Add a PDF File or a PDF URL');
		await expect(run({ action: fillPdfForm, propsValue: { pdfUrl: 'http://x.io/a.pdf', fields } }).result).rejects.toThrow('HTTPS');
		const big = new ApFile('big.pdf', Buffer.alloc(4_500_001));
		await expect(run({ action: fillPdfForm, propsValue: { file: big, fields } }).result).rejects.toThrow('PDF URL');
		expect(send).not.toHaveBeenCalled();
	});

	it('maps an API error to a readable message with the field details', async () => {
		send.mockRejectedValueOnce(failure(400, { error: 'unknown_field', details: 'No field matches "Nmae". Did you mean "Name"?' }));
		const { result } = run({ action: fillPdfForm, propsValue: { file: pdfFile(), fields: { Nmae: 'x' } } });
		await expect(result).rejects.toThrow('PDFops error (HTTP 400, unknown_field): No field matches "Nmae". Did you mean "Name"?');
	});

	it('explains a 413 and a 429', async () => {
		send.mockRejectedValueOnce(failure(413, { error: 'request_too_large', details: 'Body over 4.5 MB' }));
		await expect(run({ action: fillPdfForm, propsValue: { file: pdfFile(), fields: { A: 'b' } } }).result).rejects.toThrow('up to 25 MB with an API key');
		send.mockRejectedValueOnce(failure(429, { error: 'rate_limited', details: 'Monthly quota reached' }));
		await expect(run({ action: fillPdfForm, propsValue: { file: pdfFile(), fields: { A: 'b' } } }).result).rejects.toThrow('monthly quota');
	});
});

describe('Merge PDFs', () => {
	it('sends files then links as repeated multipart fields and writes merged.pdf', async () => {
		send.mockResolvedValueOnce(reply(Buffer.from('%PDF-merged')));
		const { result } = run({
			action: mergePdfs,
			propsValue: { files: [{ file: pdfFile('a.pdf') }, { file: pdfFile('b.pdf') }], urls: ['https://example.com/c.pdf'] },
		});
		await expect(result).resolves.toMatchObject({ file: 'file://merged.pdf', file_name: 'merged.pdf' });
		expect(sent().url).toBe('https://pdfops.dev/api/merge');
		const form = sent().body as FormData;
		expect(form.getAll('pdf').map((part) => (part as File).name)).toEqual(['a.pdf', 'b.pdf']);
		expect(form.getAll('pdf_url')).toEqual(['https://example.com/c.pdf']);
	});

	it('needs at least two inputs', async () => {
		await expect(run({ action: mergePdfs, propsValue: { files: [{ file: pdfFile() }], urls: [] } }).result).rejects.toThrow('between 2 and 20');
		expect(send).not.toHaveBeenCalled();
	});
});

describe('Extract Text', () => {
	it('passes OCR, pages and format=json and returns the JSON untouched', async () => {
		const body = { pageCount: 2, pages: [{ page: 1, text: 'hello' }], truncated: true, nextPage: 13 };
		send.mockResolvedValueOnce(reply(body, 'application/json'));
		const { result } = run({ action: extractText, propsValue: { file: pdfFile('scan.pdf'), pages: ' 1-12 ', ocr: 'auto' } });
		await expect(result).resolves.toEqual(body);
		expect(sent().url).toBe('https://pdfops.dev/api/extract-text');
		const form = sent().body as FormData;
		expect(form.get('ocr')).toBe('auto');
		expect(form.get('pages')).toBe('1-12');
		expect(form.get('format')).toBe('json');
	});

	it('defaults OCR off and omits pages', async () => {
		send.mockResolvedValueOnce(reply({ pages: [] }, 'application/json'));
		await run({ action: extractText, propsValue: { pdfUrl: 'https://example.com/a.pdf', ocr: 'false' } }).result;
		const form = sent().body as FormData;
		expect(form.get('ocr')).toBe('false');
		expect(form.get('pages')).toBeNull();
	});
});

describe('Convert HTML to PDF', () => {
	it('sends a JSON body and writes the named PDF', async () => {
		send.mockResolvedValueOnce(reply(Buffer.from('%PDF-html')));
		const { result } = run({ action: htmlToPdf, propsValue: { html: '<h1>Hi</h1>', pageSize: 'a4', landscape: true, printBackground: false, fileName: 'invoice.pdf' } });
		await expect(result).resolves.toEqual({ file: 'file://invoice.pdf', file_name: 'invoice.pdf', size_bytes: 9 });
		expect(sent().url).toBe('https://pdfops.dev/api/html-to-pdf');
		expect(sent().headers['Content-Type']).toBe('application/json');
		expect(sent().body).toEqual({ html: '<h1>Hi</h1>', page_size: 'a4', landscape: true, print_background: false });
	});

	it('names the file document.pdf by default', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		await expect(run({ action: htmlToPdf, propsValue: { html: '<p>x</p>', pageSize: 'letter' } }).result).resolves.toMatchObject({ file_name: 'document.pdf' });
	});
});

describe('Extract Pages', () => {
	it('sends the page list with the PDF', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		const { result } = run({ action: extractPages, propsValue: { file: pdfFile('report.pdf'), pages: ' 3,1 ' } });
		await expect(result).resolves.toMatchObject({ file_name: 'report-pages.pdf' });
		expect(sent().url).toBe('https://pdfops.dev/api/extract-pages');
		expect((sent().body as FormData).get('pages')).toBe('3,1');
	});
});

describe('Split PDF', () => {
	it('writes one file per returned part', async () => {
		const parts = [
			{ pages: '1-2', page_count: 2, pdf: Buffer.from('%PDF-one').toString('base64') },
			{ pages: '3', page_count: 1, pdf: Buffer.from('%PDF-two!').toString('base64') },
		];
		send.mockResolvedValueOnce(reply({ count: 2, parts }, 'application/json'));
		const { result, written } = run({ action: splitPdf, propsValue: { file: pdfFile('book.pdf'), ranges: '1-2,3' } });
		await expect(result).resolves.toEqual({
			count: 2,
			parts: [
				{ pages: '1-2', page_count: 2, file: 'file://book-part-1.pdf', file_name: 'book-part-1.pdf', size_bytes: 8 },
				{ pages: '3', page_count: 1, file: 'file://book-part-2.pdf', file_name: 'book-part-2.pdf', size_bytes: 9 },
			],
		});
		expect(written.map((item) => item.fileName)).toEqual(['book-part-1.pdf', 'book-part-2.pdf']);
		expect((sent().body as FormData).get('ranges')).toBe('1-2,3');
	});

	it('sends every and requires exactly one of ranges or every', async () => {
		send.mockResolvedValueOnce(reply({ count: 0, parts: [] }, 'application/json'));
		await run({ action: splitPdf, propsValue: { file: pdfFile(), every: 2 } }).result;
		expect((sent().body as FormData).get('every')).toBe('2');
		await expect(run({ action: splitPdf, propsValue: { file: pdfFile() } }).result).rejects.toThrow('exactly one');
		await expect(run({ action: splitPdf, propsValue: { file: pdfFile(), ranges: '1', every: 2 } }).result).rejects.toThrow('exactly one');
	});
});

describe('Get PDF Form Fields', () => {
	it('posts the PDF to inspect and returns the field list', async () => {
		const body = { count: 1, fields: [{ name: 'Name', type: 'text' }], fillTemplate: { Name: '' } };
		send.mockResolvedValueOnce(reply(body, 'application/json'));
		await expect(run({ action: getFormFields, propsValue: { file: pdfFile() } }).result).resolves.toEqual(body);
		expect(sent()).toMatchObject({ method: HttpMethod.POST, url: 'https://pdfops.dev/api/inspect' });
		expect(((sent().body as FormData).get('pdf') as File).name).toBe('form.pdf');
	});
});

describe('Parse Invoice PDF', () => {
	it('posts a link to parse-invoice and returns the JSON', async () => {
		const body = { invoice_number: 'INV-1', grand_total: 10 };
		send.mockResolvedValueOnce(reply(body, 'application/json'));
		await expect(run({ action: parseInvoice, propsValue: { pdfUrl: 'https://example.com/i.pdf' } }).result).resolves.toEqual(body);
		expect(sent().url).toBe('https://pdfops.dev/api/parse-invoice');
		expect((sent().body as FormData).get('pdf_url')).toBe('https://example.com/i.pdf');
	});
});

describe('Create Invoice PDF', () => {
	const items = [{ description: 'Design', quantity: 2, unit_price: 450 }];

	it('sends only the filled fields and names the file after the invoice number', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		const { result } = run({ action: createInvoice, propsValue: { from: 'A', to: 'B', items, invoiceNumber: 'INV-7', taxRate: 0, date: '', currency: undefined } });
		await expect(result).resolves.toMatchObject({ file_name: 'INV-7.pdf' });
		expect(sent().url).toBe('https://pdfops.dev/api/invoice');
		expect(sent().headers['Content-Type']).toBe('application/json');
		expect(sent().body).toEqual({ from: 'A', to: 'B', items, invoice_number: 'INV-7', tax_rate: 0 });
	});

	it('names the file invoice.pdf without a number', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		await expect(run({ action: createInvoice, propsValue: { from: 'A', to: 'B', items } }).result).resolves.toMatchObject({ file_name: 'invoice.pdf' });
	});
});

describe('Convert Word to PDF', () => {
	it('uploads the file under the file field and writes a PDF with the same stem', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		const { result } = run({ action: officeToPdf, propsValue: { file: { filename: 'report.docx', data: PDF } } });
		await expect(result).resolves.toMatchObject({ file_name: 'report.pdf' });
		expect(sent().url).toBe('https://pdfops.dev/api/office-to-pdf');
		expect(((sent().body as FormData).get('file') as File).name).toBe('report.docx');
	});

	it('refuses a file over 4 MB without suggesting a URL input it does not have', async () => {
		const big = { filename: 'big.docx', data: Buffer.alloc(4 * 1024 * 1024 + 1) };
		await expect(run({ action: officeToPdf, propsValue: { file: big } }).result).rejects.toThrow(/^big\.docx is over the 4 MB limit for conversion\.$/);
		expect(send).not.toHaveBeenCalled();
	});
});

describe('error wording', () => {
	it('reports a link that could not be downloaded as a rejected request, not an outage', async () => {
		send.mockRejectedValueOnce(failure(502, { error: 'source_fetch_failed', details: 'Fetching example.com failed: HTTP 404.' }));
		const { result } = run({ action: extractPages, propsValue: { pdfUrl: 'https://example.com/a.pdf', pages: '1' } });
		await expect(result).rejects.toMatchObject({ status: 400, message: 'PDFops error (source_fetch_failed): Fetching example.com failed: HTTP 404.' });
	});

	it('points a scanned invoice at Extract Text with OCR', async () => {
		send.mockRejectedValueOnce(failure(422, { error: 'no_text_layer', details: 'page 1 has no text layer (a scan).' }));
		const { result } = run({ action: parseInvoice, propsValue: { file: pdfFile() } });
		await expect(result).rejects.toThrow('Extract Text and OCR turned on.');
	});

	it('does not repeat the key hint when the API message already links to it', async () => {
		send.mockRejectedValueOnce(failure(401, { error: 'invalid_api_key', details: 'Get a fresh one at https://pdfops.dev/pricing' }));
		const { result } = run({ action: extractPages, propsValue: { file: pdfFile(), pages: '1' } });
		await expect(result).rejects.toMatchObject({ message: 'PDFops error (HTTP 401, invalid_api_key): Get a fresh one at https://pdfops.dev/pricing.' });
	});
});

describe('transport errors', () => {
	it('says PDFops could not be reached when there is no HTTP response', async () => {
		send.mockRejectedValueOnce(new Error('fetch failed'));
		await expect(run({ action: extractPages, propsValue: { file: pdfFile(), pages: '1' } }).result).rejects.toThrow('Could not reach PDFops: fetch failed');
	});
});

describe('files as the engine delivers them', () => {
	// The engine hands an empty File prop over as null, and a published piece gets a plain object, not an ApFile instance.
	const plain = (name: string) => ({ filename: name, data: PDF, extension: 'pdf' });

	it('uses the PDF URL when the file prop is null', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		await run({ action: extractPages, propsValue: { file: null, pdfUrl: 'https://example.com/a%20b.pdf', pages: '1' } }).result;
		const form = sent().body as FormData;
		expect(form.get('pdf_url')).toBe('https://example.com/a%20b.pdf');
		expect(form.get('pdf')).toBeNull();
	});

	it('says to add a file or link when the file prop is null and there is no link', async () => {
		await expect(run({ action: extractPages, propsValue: { file: null, pages: '1' } }).result).rejects.toThrow('Add a PDF File or a PDF URL.');
		expect(send).not.toHaveBeenCalled();
	});

	it('accepts a plain-object file in a single-source action', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		const { result } = run({ action: fillPdfForm, propsValue: { file: plain('w9.pdf'), fields: { A: 'b' } } });
		await expect(result).resolves.toMatchObject({ file_name: 'w9-filled.pdf' });
		expect(((sent().body as FormData).get('pdf') as File).name).toBe('w9.pdf');
	});

	it('accepts plain-object files in Merge PDFs', async () => {
		send.mockResolvedValueOnce(reply(PDF));
		await run({ action: mergePdfs, propsValue: { files: [{ file: plain('a.pdf') }, { file: plain('b.pdf') }] } }).result;
		expect((sent().body as FormData).getAll('pdf').map((part) => (part as File).name)).toEqual(['a.pdf', 'b.pdf']);
	});

	it('rejects a merge entry that is not a file', async () => {
		await expect(run({ action: mergePdfs, propsValue: { files: [{ file: null }, { file: plain('b.pdf') }] } }).result).rejects.toThrow('PDF File #1 could not be read');
	});

	it('never uses instanceof ApFile in the piece source', () => {
		const offenders = sourceFiles(join(__dirname, '..', 'src')).filter((file) => /instanceof\s+ApFile/.test(readFileSync(file, 'utf8')));
		expect(offenders).toEqual([]);
	});
});

describe('limits and response handling', () => {
	it('refuses a single file over 4 MB and a merge over 4.5 MB in total', async () => {
		const big = { filename: 'big.pdf', data: Buffer.alloc(4 * 1024 * 1024 + 1) };
		await expect(run({ action: extractPages, propsValue: { file: big, pages: '1' } }).result).rejects.toThrow('big.pdf is over the 4 MB per file limit. Use the PDF URL input instead (up to 25 MB with an API key).');
		const three = { filename: 'm.pdf', data: Buffer.alloc(3_000_000) };
		await expect(run({ action: mergePdfs, propsValue: { files: [{ file: three }, { file: three }] } }).result).rejects.toThrow('4.5 MB per request');
		expect(send).not.toHaveBeenCalled();
	});

	it('reports a timeout in plain words', async () => {
		send.mockRejectedValueOnce(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }));
		await expect(run({ action: extractPages, propsValue: { file: pdfFile(), pages: '1' } }).result).rejects.toThrow('PDFops did not answer within 120 seconds.');
	});

	it('joins error text and hint with one full stop', async () => {
		send.mockRejectedValueOnce(failure(429, { error: 'rate_limited', details: 'Quota reached.' }));
		await expect(run({ action: extractPages, propsValue: { file: pdfFile(), pages: '1' } }).result).rejects.toThrow(
			'PDFops error (HTTP 429, rate_limited): Quota reached. The monthly quota or the rate limit was reached. See plans and limits at https://pdfops.dev/pricing.',
		);
	});

	it('fails on a JSON action whose answer is not JSON, and on a split part without a PDF', async () => {
		send.mockResolvedValueOnce(reply(Buffer.from('<html>'), 'text/html'));
		await expect(run({ action: extractText, propsValue: { file: pdfFile(), ocr: 'false' } }).result).rejects.toThrow('PDFops returned an unreadable response.');
		send.mockResolvedValueOnce(reply({ count: 1, parts: [{ pages: '1', page_count: 1 }] }, 'application/json'));
		const { result, written } = run({ action: splitPdf, propsValue: { file: pdfFile(), ranges: '1' } });
		await expect(result).rejects.toThrow('without a PDF');
		expect(written).toEqual([]);
	});

	it('gives a clean error for an unparsable link', async () => {
		await expect(run({ action: extractPages, propsValue: { pdfUrl: 'https://', pages: '1' } }).result).rejects.toThrow('HTTPS');
	});
});

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith('.ts') ? [path] : [];
	});
}
