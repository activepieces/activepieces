import { createAction, Property } from '@activepieces/pieces-framework';
import { googleDocsAuth } from '../auth';
import { googleDocsApi } from '../common/api';
import { googleDocsClient } from '../common/client';
import { createDocumentActionOutputSchema } from '../output-schemas';

export const createDocumentAction = createAction({
  auth: googleDocsAuth,
  name: 'create_document',
  classification: 'WRITE',
  description: 'Create a document on Google Docs.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates a brand-new Google Docs document with the given title and writes the provided text into it. Use when an agent needs to generate a fresh document from content it has produced; to add to an existing document use Append Text instead. Not idempotent: every call creates a separate new document.',
    idempotent: false,
  },
  displayName: 'Create Document',
  propertyGroups: [
    {
      key: 'document',
      display: 'section',
      label: 'Document',
      icon: 'file',
      props: ['title'],
    },
    {
      key: 'content',
      display: 'section',
      label: 'Content',
      icon: 'text',
      props: ['body'],
    },
  ],
  props: {
    title: Property.ShortText({
      displayName: 'Document Title',
      placeholder: 'Weekly sync notes',
      required: true,
    }),
    body: Property.LongText({
      displayName: 'Document Content',
      placeholder: 'Agenda, decisions, action items',
      required: true,
    }),
  },
  outputSchema: createDocumentActionOutputSchema,
  async run(context) {
    const accessToken = await googleDocsClient.getAccessToken({ auth: context.auth });
    const document = await googleDocsApi.createDocument({
      title: context.propsValue.title,
      accessToken,
    });
    const response = await googleDocsApi.writeOrTrash({
      auth: context.auth,
      documentId: document.documentId,
      write: () =>
        googleDocsApi.writeToDocument({
          documentId: document.documentId,
          text: context.propsValue.body,
          accessToken,
        }),
    });

    return response;
  },
});
