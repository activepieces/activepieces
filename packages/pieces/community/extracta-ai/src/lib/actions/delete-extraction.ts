import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { extractaAiAuth } from '../common/auth';
import { extractaApi, extractaHelpers } from '../common/client';

export const deleteExtraction = createAction({
  auth: extractaAiAuth,
  name: 'delete_extraction',
  displayName: 'Delete Extraction',
  description: 'Permanently deletes an extraction, one of its batches, or one file. Choose in What to Delete whether to remove the whole extraction, one batch, or one file.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description: 'Permanently deletes Extracta.ai data; cannot be undone. Set scope explicitly: "extraction" deletes the whole extraction with all its batches, files and results (only extractionId is sent); "batch" deletes one batch and its files (needs batchId); "file" deletes one file (needs batchId and fileId). A missing ID for the chosen scope fails before anything is deleted. Confirm scope with the user before calling. Idempotent: repeating a delete returns status "deleted" again without an error.',
    idempotent: true,
  },
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status' },
      { key: 'deletedAt', label: 'Deleted At (epoch ms)', format: 'number' },
    ],
  },
  props: {
    scope: Property.StaticDropdown({
      displayName: 'What to Delete',
      description: 'Whole extraction (all batches, files and results), one batch, or one file.',
      required: true,
      options: {
        options: [
          { label: 'Whole extraction', value: 'extraction' },
          { label: 'One batch', value: 'batch' },
          { label: 'One file', value: 'file' },
        ],
      },
    }),
    extractionId: Property.ShortText({
      displayName: 'Extraction ID',
      description: 'The ID of the extraction, returned by Create Extraction or Extract File Data, or found in the Extracta.ai dashboard.',
      required: true,
    }),
    batchId: Property.ShortText({
      displayName: 'Batch ID',
      description: 'Required when What to Delete is "One batch" or "One file".',
      required: false,
    }),
    fileId: Property.ShortText({
      displayName: 'File ID',
      description: 'Required when What to Delete is "One file".',
      required: false,
    }),
  },
  async run(context) {
    const { scope, extractionId, batchId, fileId } = context.propsValue;
    return extractaApi.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.DELETE,
      path: '/deleteExtraction',
      body: extractaHelpers.buildDeleteBody({ scope, extractionId, batchId: batchId ?? undefined, fileId: fileId ?? undefined }),
      operation: 'delete extraction',
    });
  },
});
