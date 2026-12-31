import { copyDocumentAction } from './documents/copy-document';
import { createTextDocumentAction } from './documents/create-text-document';
import { getDocumentAction } from './documents/get-document';
import { getDocumentEndIndexAction } from './documents/get-document-end-index';
import { getDocumentPlaintextAction } from './documents/get-document-plaintext';
import { exportAsPdfAction } from './documents/export-as-pdf';
import { searchDocumentsAction } from './documents/search-documents';
import { updateDocumentStyleAction } from './documents/update-document-style';
import { batchUpdateAction } from './documents/batch-update';
import { insertTextAction } from './text/insert-text';
import { deleteContentRangeAction } from './text/delete-content-range';
import { replaceAllTextAction } from './text/replace-all-text';
import { insertPageBreakAction } from './text/insert-page-break';
import { createParagraphBulletsAction } from './text/create-paragraph-bullets';
import { deleteParagraphBulletsAction } from './text/delete-paragraph-bullets';
import { createNamedRangeAction } from './text/create-named-range';
import { deleteNamedRangeAction } from './text/delete-named-range';
import { createDocumentFromMarkdownAction } from './markdown/create-document-from-markdown';
import { replaceBodyWithMarkdownAction } from './markdown/replace-body-with-markdown';
import { replaceSectionWithMarkdownAction } from './markdown/replace-section-with-markdown';
import { insertTableAction } from './tables/insert-table';
import { insertTableRowAction } from './tables/insert-table-row';
import { insertTableColumnAction } from './tables/insert-table-column';
import { deleteTableRowAction } from './tables/delete-table-row';
import { deleteTableColumnAction } from './tables/delete-table-column';
import { insertTextInTableCellAction } from './tables/insert-text-in-table-cell';
import { insertImageInTableCellAction } from './tables/insert-image-in-table-cell';
import { unmergeTableCellsAction } from './tables/unmerge-table-cells';
import { updateTableRowStyleAction } from './tables/update-table-row-style';
import { createAndPopulateTableAction } from './tables/create-and-populate-table';
import { createHeaderAction } from './headers-footers/create-header';
import { createFooterAction } from './headers-footers/create-footer';
import { deleteHeaderAction } from './headers-footers/delete-header';
import { deleteFooterAction } from './headers-footers/delete-footer';
import { createFootnoteAction } from './headers-footers/create-footnote';
import { insertInlineImageAction } from './images/insert-inline-image';
import { replaceImageAction } from './images/replace-image';

export const googleDocsAiActions = [
	getDocumentPlaintextAction,
	replaceAllTextAction,
	searchDocumentsAction,
	copyDocumentAction,
	getDocumentEndIndexAction,
	insertTextAction,
	deleteContentRangeAction,
	createDocumentFromMarkdownAction,
	getDocumentAction,
	createTextDocumentAction,
	createFooterAction,
	createFootnoteAction,
	createHeaderAction,
	createNamedRangeAction,
	createParagraphBulletsAction,
	deleteFooterAction,
	deleteHeaderAction,
	deleteNamedRangeAction,
	deleteParagraphBulletsAction,
	deleteTableColumnAction,
	deleteTableRowAction,
	insertTableAction,
	insertTableColumnAction,
	insertTableRowAction,
	insertTextInTableCellAction,
	insertImageInTableCellAction,
	unmergeTableCellsAction,
	updateTableRowStyleAction,
	insertInlineImageAction,
	insertPageBreakAction,
	replaceImageAction,
	updateDocumentStyleAction,
	exportAsPdfAction,
	createAndPopulateTableAction,
	replaceBodyWithMarkdownAction,
	replaceSectionWithMarkdownAction,
	batchUpdateAction,
];
