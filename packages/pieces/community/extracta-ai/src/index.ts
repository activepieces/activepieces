import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { extractaAiAuth } from './lib/common';
import { extractaApi } from './lib/common/client';
import { extractFileData } from './lib/actions/extract-file-data';
import { uploadFile } from './lib/actions/upload-file';
import { getExtractionResults } from './lib/actions/get-extraction-results';
import { createExtraction } from './lib/actions/create-extraction';
import { getExtraction } from './lib/actions/get-extraction';
import { updateExtraction } from './lib/actions/update-extraction';
import { deleteExtraction } from './lib/actions/delete-extraction';
import { getCredits } from './lib/actions/get-credits';
import { newDocumentProcessed } from './lib/triggers/new-document-processed';
import { extractionFailed } from './lib/triggers/extraction-failed';

export const extractaAi = createPiece({
  displayName: 'Extracta.ai',
  description: 'An AI document extraction & content analysis platform that transforms unstructured files (PDFs, images, URLs, etc.) into structured data.',
  auth: extractaAiAuth,
  minimumSupportedRelease: '0.86.4',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  logoUrl: 'https://cdn.activepieces.com/pieces/extracta-ai.png',
  authors: ['fortunamide', 'onyedikachi-david', 'OdaiAhmed99'],
  actions: [
    extractFileData,
    uploadFile,
    getExtractionResults,
    createExtraction,
    getExtraction,
    updateExtraction,
    deleteExtraction,
    getCredits,
    createCustomApiCallAction({
      auth: extractaAiAuth,
      baseUrl: () => 'https://api.extracta.ai/api/v1',
      authMapping: async (auth, propsValue) => {
        extractaApi.assertApiUrl({ url: propsValue['url']?.['url'] });
        return { Authorization: `Bearer ${auth.secret_text}` };
      },
    }),
  ],
  triggers: [newDocumentProcessed, extractionFailed],
});
