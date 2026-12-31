import { googleDocsAuth } from '../auth';
import { googleDocsApi } from '../common/api';
import { googleDocsClient } from '../common/client';
import { googleDocsProps } from '../common/props';
import { Property, createAction } from "@activepieces/pieces-framework";
import { appendTextActionOutputSchema } from '../output-schemas';

export const appendTextAction = createAction({
    auth: googleDocsAuth,
    name: 'append_text',
    classification: 'WRITE',
    description: 'Add text to the end of a document.',
    audience: 'human',
    aiMetadata: {
      description:
        'Appends text to the end of an existing Google Docs document identified by its ID. Use when an agent needs to add content to a known document without altering its existing text. Requires the document ID; not idempotent, since each call inserts the text again, accumulating duplicates.',
      idempotent: false,
    },
    displayName: 'Append Text',
    propertyGroups: [
      {
        key: 'document',
        display: 'section',
        label: 'Document',
        icon: 'file',
        props: ['documentId'],
      },
      {
        key: 'content',
        display: 'section',
        label: 'Content',
        icon: 'text',
        props: ['text'],
      },
    ],
    props: {
      documentId: googleDocsProps.documentId({ required: true }),
      text: Property.LongText({
        displayName: 'Text',
        description: 'Added to the end of the document.',
        required: true,
      }),
    },
    outputSchema: appendTextActionOutputSchema,
    async run(context) {
      return await googleDocsApi.writeToDocument({
        documentId: context.propsValue.documentId,
        text: context.propsValue.text,
        accessToken: await googleDocsClient.getAccessToken({ auth: context.auth }),
      });
    },
  });
