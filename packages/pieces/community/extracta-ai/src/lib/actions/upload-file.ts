import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { extractaAiAuth } from '../common/auth';
import { extractaApi, extractaHelpers, SUPPORTED_FILE_TYPES } from '../common/client';

export const uploadFile = createAction({
  auth: extractaAiAuth,
  name: 'upload_file',
  displayName: 'Upload File',
  description: 'Uploads a document to an existing extraction. Processing is asynchronous; use Get Extraction Results or a trigger to read the data.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description: `Uploads one document (${SUPPORTED_FILE_TYPES.join(', ')}) to an existing Extracta.ai extraction (extractionId from Create Extraction or the user) so it is processed against that extraction's fields. Pass batchId to add it to an existing batch, otherwise a new batch is created. Returns extractionId, batchId and the uploaded files with their fileId. Processing is asynchronous and spends credits per page: wait a few seconds, then call Get Extraction Results with extractionId and batchId. Not idempotent: every call uploads and bills again.`,
    idempotent: false,
  },
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status' },
      { key: 'extractionId', label: 'Extraction ID' },
      { key: 'batchId', label: 'Batch ID' },
      {
        key: 'files',
        label: 'Files',
        labelKey: 'fileName',
        listItems: [
          { key: 'fileId', label: 'File ID' },
          { key: 'fileName', label: 'File Name' },
          { key: 'numberOfPages', label: 'Number of Pages', format: 'number' },
          { key: 'url', label: 'File URL', format: 'url' },
        ],
      },
    ],
  },
  props: {
    extractionId: Property.ShortText({
      displayName: 'Extraction ID',
      description: 'Unique identifier for the extraction',
      required: true,
    }),
    file: Property.File({
      displayName: 'File',
      description: `Document file to upload. Supported: ${SUPPORTED_FILE_TYPES.join(', ')}.`,
      required: true,
    }),
    batchId: Property.ShortText({
      displayName: 'Batch ID',
      description: 'The ID of an existing batch to add the file to (optional). If not provided, a new batch is created.',
      required: false,
    }),
  },
  async run(context) {
    const { file, extractionId, batchId } = context.propsValue;
    const form = extractaHelpers.buildUploadForm({ file, extractionId: extractaHelpers.readText(extractionId) ?? extractionId, batchId: extractaHelpers.readText(batchId) });
    return extractaApi.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/uploadFiles',
      multipart: form,
      operation: 'upload file',
    });
  },
});
