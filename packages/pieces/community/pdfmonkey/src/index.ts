import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { pdfmonkeyAuth } from './lib/common/auth';
import { pdfmonkeyCustomApiCall } from './lib/actions/custom-api-call';
import { generateDocumentAction } from './lib/actions/generate-document';
import { generateDocumentAiAction } from './lib/actions/generate-document-ai';
import { findDocumentAction } from './lib/actions/find-document';
import { getDocumentAiAction } from './lib/actions/get-document-ai';
import { listDocumentsAction } from './lib/actions/list-documents';
import { updateDocumentAction } from './lib/actions/update-document';
import { downloadDocumentAction } from './lib/actions/download-document';
import { deleteDocumentAction } from './lib/actions/delete-document';
import { deleteDocumentAiAction } from './lib/actions/delete-document-ai';
import { listTemplatesAction } from './lib/actions/list-templates';
import { getTemplateAction } from './lib/actions/get-template';
import { getCurrentUserAction } from './lib/actions/get-current-user';
import { documentGeneratedTrigger } from './lib/triggers/document-generated';

export const pdfmonkey = createPiece({
  displayName: 'PDFMonkey',
  description: 'Generate PDF documents from templates and JSON data.',
  auth: pdfmonkeyAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/pdfmonkey.png',
  authors: ['Sanket6652'],
  categories: [PieceCategory.CONTENT_AND_FILES],
  actions: [
    generateDocumentAction,
    generateDocumentAiAction,
    findDocumentAction,
    getDocumentAiAction,
    listDocumentsAction,
    updateDocumentAction,
    downloadDocumentAction,
    deleteDocumentAction,
    deleteDocumentAiAction,
    listTemplatesAction,
    getTemplateAction,
    getCurrentUserAction,
    pdfmonkeyCustomApiCall,
  ],
  triggers: [documentGeneratedTrigger],
});
