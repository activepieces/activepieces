import { googleDocsAuth } from '../auth';
import { googleDocsClient } from '../common/client';
import { createAction } from '@activepieces/pieces-framework';
import { googleDocsProps } from '../common/props';
import { readDocumentActionOutputSchema } from '../output-schemas';

export const readDocumentAction = createAction({
  displayName: 'Read Document',
  auth: googleDocsAuth,
  name: 'read_document',
  classification: 'READ',
  description: 'Read a document from Google Docs.',
  audience: 'human',
  aiMetadata: {
    description:
      'Fetches the full content and structure of a Google Docs document by its ID. The content of every tab is under tabs. Use when an agent needs to inspect, summarize, or extract text from a known document. Requires the document ID (not a name or URL); read-only and idempotent.',
    idempotent: true,
  },
  props: {
    documentId: googleDocsProps.documentId({ required: true }),
  },
  outputSchema: readDocumentActionOutputSchema,
  async run(context) {
    const { docs } = await googleDocsClient.create({ auth: context.auth });
    const response = await docs.documents.get({
      documentId: context.propsValue.documentId,
      includeTabsContent: true,
    });

    if (response.status !== 200) {
      throw new Error('Error reading document');
    }

    return response.data;
  },
});
