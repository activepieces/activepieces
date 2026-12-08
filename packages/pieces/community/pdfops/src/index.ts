import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { pdfopsAuth } from './lib/auth';
import { extractPages } from './lib/actions/extract-pages';
import { extractText } from './lib/actions/extract-text';
import { fillPdfForm } from './lib/actions/fill-pdf-form';
import { htmlToPdf } from './lib/actions/html-to-pdf';
import { mergePdfs } from './lib/actions/merge-pdfs';
import { splitPdf } from './lib/actions/split-pdf';
import { BASE_URL, pdfopsHeaders } from './lib/common/client';

export const pdfops = createPiece({
	displayName: 'PDFops',
	description: 'Fill PDF forms, merge, split and extract pages, read text with OCR, and turn HTML into PDF through the hosted PDFops API.',
	categories: [PieceCategory.CONTENT_AND_FILES],
	logoUrl: 'https://cdn.activepieces.com/pieces/pdfops.png',
	auth: pdfopsAuth,
	minimumSupportedRelease: '0.88.2',
	authors: ['thomasthinks'],
	actions: [
		fillPdfForm,
		mergePdfs,
		extractText,
		htmlToPdf,
		extractPages,
		splitPdf,
		createCustomApiCallAction({
			baseUrl: () => BASE_URL,
			auth: pdfopsAuth,
			authMapping: async (auth) => pdfopsHeaders(auth.secret_text),
		}),
	],
	triggers: [],
});
