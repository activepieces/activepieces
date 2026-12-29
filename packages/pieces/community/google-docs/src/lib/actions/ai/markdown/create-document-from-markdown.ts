import { googleDocsAuth } from '../../../auth';
import { googleDocsApi } from '../../../common/api';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { Property, createAction } from '@activepieces/pieces-framework';
import { createDocumentFromMarkdownActionOutputSchema } from '../../../output-schemas';

export const createDocumentFromMarkdownAction = createAction({
  auth: googleDocsAuth,
  name: 'create_document_from_markdown',
  classification: 'WRITE',
  displayName: 'Create Document from Markdown',
  description: 'Create a Google Docs document from Markdown content',
  audience: 'ai',
  aiMetadata: {
    description:
      'Creates a new Google Docs document and populates it from Markdown text, converting headings (#, ##, ###), bullet lists (-, *, +; indent sub-items to nest them), and paragraphs into native Google Docs formatting. Use when an agent has Markdown content (the format LLMs produce natively) and wants a formatted document in one call. Inline styling such as bold/italic is inserted as plain text. Not idempotent: each call creates a new document.',
    idempotent: false,
  },
  outputSchema: createDocumentFromMarkdownActionOutputSchema,
  props: {
    title: Property.ShortText({
      displayName: 'Title',
      description: 'The title (and file name) of the new document.',
      required: true,
    }),
    markdown: Property.LongText({
      displayName: 'Markdown Content',
      description: 'Markdown text. Supports headings (#/##/###), bullet lists (-/*/+), and paragraphs.',
      required: true,
    }),
  },
  async run(context) {
    const { title, markdown } = context.propsValue;
    const { docs } = await googleDocsClient.create({ auth: context.auth });

    let documentId: string;
    try {
      const created = await docs.documents.create({ requestBody: { title } });
      if (!created.data.documentId) {
        throw new Error('Google Docs did not return a document ID for the new document.');
      }
      documentId = created.data.documentId;
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'create' }));
    }

    const requests = googleDocsUtils.markdownToBatchRequests({ markdown });
    if (requests.length > 0) {
      await googleDocsApi.writeOrTrash({
        auth: context.auth,
        documentId,
        write: async () => {
          try {
            await docs.documents.batchUpdate({ documentId, requestBody: { requests } });
          } catch (error) {
            throw new Error(googleDocsUtils.formatError({ error, action: 'populate the new' }));
          }
        },
      });
    }

    return {
      success: true,
      documentId,
      title,
      url: `https://docs.google.com/document/d/${documentId}/edit`,
    };
  },
});
