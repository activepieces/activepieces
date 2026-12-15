import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { extractaAiAuth } from '../common/auth';
import { extractaApi, extractaHelpers } from '../common/client';

const POLL_INTERVAL_MS = 3000;
const MAX_WAIT_MS = 120000;

export const getExtractionResults = createAction({
  auth: extractaAiAuth,
  name: 'get_extraction_results',
  displayName: 'Get Extraction Results',
  description: 'Fetches the extracted data of a batch. Returns status "waiting" while files are still processing; keep at least 2 seconds between requests.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description: 'Reads the extracted data for a batch of an Extracta.ai extraction (extractionId and batchId from Upload File, Get Extraction or a trigger); pass fileId to narrow to one file. Returns files[] with fileName, status, result (the extracted fields) and url. When processing is not finished the response has status "waiting" and no files: wait a few seconds (at least 2) and call again. Read-only.',
    idempotent: true,
  },
  outputSchema: {
    fields: [
      { key: 'extractionId', label: 'Extraction ID' },
      { key: 'batchId', label: 'Batch ID' },
      { key: 'fileId', label: 'File ID' },
      { key: 'status', label: 'Status', description: '"waiting" while the batch is still processing' },
      {
        key: 'files',
        label: 'Files',
        labelKey: 'fileName',
        listItems: [
          { key: 'fileId', label: 'File ID' },
          { key: 'fileName', label: 'File Name' },
          { key: 'status', label: 'Status' },
          { key: 'result', label: 'Result', dynamicKey: true },
          { key: 'url', label: 'File URL', format: 'url' },
          { key: 'errorMessage', label: 'Error Message' },
          {
            key: 'documentInfo',
            label: 'Document Info',
            children: [
              { key: 'totalPages', label: 'Total Pages', format: 'number' },
              {
                key: 'pages',
                label: 'Pages',
                labelKey: 'pageNumber',
                listItems: [
                  { key: 'pageNumber', label: 'Page Number', format: 'number' },
                  { key: 'width', label: 'Width', format: 'number' },
                  { key: 'height', label: 'Height', format: 'number' },
                  { key: 'unit', label: 'Unit' },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  props: {
    extractionId: Property.ShortText({
      displayName: 'Extraction ID',
      description: 'The ID of the extraction',
      required: true,
    }),
    batchId: Property.ShortText({
      displayName: 'Batch ID',
      description: 'The ID of the batch',
      required: true,
    }),
    fileId: Property.ShortText({
      displayName: 'File ID',
      description: 'The ID of the file (optional). If provided, filters results to only that file.',
      required: false,
    }),
    waitForCompletion: Property.Checkbox({
      displayName: 'Wait for Completion',
      description: `When on, checks again every ${POLL_INTERVAL_MS / 1000} seconds for up to ${MAX_WAIT_MS / 1000} seconds while the batch is still processing, then returns the latest response.`,
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const { extractionId, batchId, fileId, waitForCompletion } = context.propsValue;
    const trimmedFileId = extractaHelpers.readText(fileId);
    const body = {
      extractionId: extractaHelpers.readText(extractionId) ?? extractionId,
      batchId: extractaHelpers.readText(batchId) ?? batchId,
      ...(trimmedFileId ? { fileId: trimmedFileId } : {}),
    };
    const deadline = Date.now() + MAX_WAIT_MS;
    let response = await fetchResults({ apiKey: context.auth.secret_text, body });
    while (waitForCompletion && isWaiting(response) && Date.now() + POLL_INTERVAL_MS < deadline) {
      await delay(POLL_INTERVAL_MS);
      response = await fetchResults({ apiKey: context.auth.secret_text, body });
    }
    return response;
  },
});

function fetchResults({ apiKey, body }: { apiKey: string; body: Record<string, string> }): Promise<unknown> {
  return extractaApi.request({ apiKey, method: HttpMethod.POST, path: '/getBatchResults', body, operation: 'get results' });
}

function isWaiting(response: unknown): boolean {
  return extractaHelpers.isRecord(response) && response['status'] === 'waiting';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

