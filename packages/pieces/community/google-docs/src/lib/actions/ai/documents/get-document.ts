import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { Property, createAction } from '@activepieces/pieces-framework';
import { readDocumentActionOutputSchema } from '../../../output-schemas';

export const getDocumentAction = createAction({
  auth: googleDocsAuth,
  name: 'get_document',
  classification: 'READ',
  displayName: 'Get Document',
  description: 'Get the full content and structure of a Google Docs document',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches the full content and structure of a Google Docs document by its ID — the raw document JSON including body elements and their character indices. The content is under tabs, one entry per tab with its tabId, title and documentTab (body, headers, footers, styles); nested tabs are under childTabs. A one-tab document has one entry. Use when an agent needs the complete structure, e.g. to locate element indices before editing. For only the readable text use Get Document Plaintext; for just the body end index use Get Document End Index. Requires the document ID; read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: readDocumentActionOutputSchema,
  props: {
    documentId: Property.ShortText({
      displayName: 'Document ID',
      description: 'The ID of the document to read (from the document URL or Search Documents).',
      required: true,
    }),
  },
  async run(context) {
    const { documentId } = context.propsValue;
    const { docs } = await googleDocsClient.create({ auth: context.auth });
    try {
      const response = await docs.documents.get({ documentId, includeTabsContent: true });
      return response.data;
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'read' }));
    }
  },
});
