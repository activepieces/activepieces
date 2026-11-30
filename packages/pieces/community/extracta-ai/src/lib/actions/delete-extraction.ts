import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { extractaAiAuth } from '../common/auth';
import { extractaApi, extractaHelpers } from '../common/client';

export const deleteExtraction = createAction({
  auth: extractaAiAuth,
  name: 'delete_extraction',
  displayName: 'Delete Extraction',
  description: 'Permanently deletes an extraction, one of its batches, or one file. Only Extraction ID deletes everything; add Batch ID to delete one batch; add File ID too to delete one file.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description: 'Permanently deletes Extracta.ai data; cannot be undone. Scope depends on the IDs given: extractionId only deletes the whole extraction with all its batches, files and results; extractionId + batchId deletes that batch and its files; extractionId + batchId + fileId deletes one file. fileId requires batchId. Confirm scope with the user before calling. Idempotent: repeating a delete returns status "deleted" again without an error.',
    idempotent: true,
  },
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status' },
      { key: 'deletedAt', label: 'Deleted At', format: 'datetime' },
    ],
  },
  props: {
    extractionId: Property.ShortText({
      displayName: 'Extraction ID',
      description: 'The ID of the extraction, returned by Create Extraction or Extract File Data, or found in the Extracta.ai dashboard.',
      required: true,
    }),
    batchId: Property.ShortText({
      displayName: 'Batch ID',
      description: 'Set to delete only this batch (and its files).',
      required: false,
    }),
    fileId: Property.ShortText({
      displayName: 'File ID',
      description: 'Set together with Batch ID to delete only this file.',
      required: false,
    }),
  },
  async run(context) {
    const { extractionId } = context.propsValue;
    const batchId = extractaHelpers.readText(context.propsValue.batchId);
    const fileId = extractaHelpers.readText(context.propsValue.fileId);
    if (fileId && !batchId) {
      throw new Error('Batch ID is required when File ID is set.');
    }
    return extractaApi.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.DELETE,
      path: '/deleteExtraction',
      body: { extractionId, ...(batchId ? { batchId } : {}), ...(fileId ? { fileId } : {}) },
      operation: 'delete extraction',
    });
  },
});
