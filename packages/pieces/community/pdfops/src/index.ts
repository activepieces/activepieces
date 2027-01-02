import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { pdfopsAuth } from './lib/auth';
import { createInvoice } from './lib/actions/create-invoice';
import { getFormFields } from './lib/actions/get-form-fields';
import { officeToPdf } from './lib/actions/office-to-pdf';
import { parseInvoice } from './lib/actions/parse-invoice';
import { extractPages } from './lib/actions/extract-pages';
import { extractText } from './lib/actions/extract-text';
import { fillPdfForm } from './lib/actions/fill-pdf-form';
import { htmlToPdf } from './lib/actions/html-to-pdf';
import { mergePdfs } from './lib/actions/merge-pdfs';
import { splitPdf } from './lib/actions/split-pdf';
import { BASE_URL, pdfopsHeaders } from './lib/common/client';

export const pdfops = createPiece({
	displayName: 'PDFops',
	description: 'Fill PDF forms, merge PDF and split PDF files, convert HTML to PDF, OCR scanned pages and extract text from PDF. Create invoice PDFs and parse invoices.',
	categories: [PieceCategory.CONTENT_AND_FILES],
	logoUrl: 'https://cdn.activepieces.com/pieces/pdfops.png',
	auth: pdfopsAuth,
	minimumSupportedRelease: '0.88.2',
	authors: ['thomasthinks'],
	actions: [
		fillPdfForm,
		getFormFields,
		mergePdfs,
		extractText,
		htmlToPdf,
		extractPages,
		splitPdf,
		createInvoice,
		parseInvoice,
		officeToPdf,
		createCustomApiCallAction({
			baseUrl: () => BASE_URL,
			auth: pdfopsAuth,
			authMapping: async (auth) => pdfopsHeaders(auth.secret_text),
		}),
	],
	triggers: [],
});
