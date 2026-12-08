import { Property } from '@activepieces/pieces-framework';
import type { ApFile } from '@activepieces/pieces-framework';
import { assertHttpsUrl, assertUploadSize, pdfBlob } from './client';

export const pdfSourceProps = {
	file: Property.File({
		displayName: 'PDF File',
		description: 'The PDF from an earlier step. Uploads are limited to 4 MB. For a larger PDF use PDF URL instead. Fill either this or PDF URL.',
		required: false,
	}),
	pdfUrl: Property.ShortText({
		displayName: 'PDF URL',
		description: 'A public HTTPS link to the PDF, fetched by PDFops. Up to 25 MB with an API key. A PDF over 4 MB counts as 5 calls. Fill either this or PDF File.',
		required: false,
	}),
};

export function addPdfSource({ form, file, pdfUrl }: { form: FormData; file: ApFile | null | undefined; pdfUrl: string | undefined }): string {
	const hasUrl = pdfUrl !== undefined && pdfUrl.trim() !== '';
	const hasFile = file !== undefined && file !== null;
	if (hasFile && hasUrl) {
		throw new Error('Fill either PDF File or PDF URL, not both.');
	}
	if (hasFile) {
		assertUploadSize([file]);
		form.append('pdf', pdfBlob(file), file.filename);
		return stemOf(file.filename);
	}
	if (hasUrl) {
		const url = assertHttpsUrl(pdfUrl, 'PDF URL');
		form.append('pdf_url', url);
		return stemOf(nameFromUrl(url));
	}
	throw new Error('Add a PDF File or a PDF URL.');
}

export function stemOf(name: string): string {
	const stem = name.replace(/\.pdf$/i, '').trim();
	return stem === '' ? 'document' : stem;
}

function nameFromUrl(url: string): string {
	try {
		const last = new URL(url).pathname.split('/').pop() ?? '';
		try {
			return decodeURIComponent(last);
		} catch {
			return last;
		}
	} catch {
		throw new Error('PDF URL must be a public HTTPS link.');
	}
}
