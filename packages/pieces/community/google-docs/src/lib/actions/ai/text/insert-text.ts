import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { Property, createAction } from '@activepieces/pieces-framework';
import type { docs_v1 } from '../../../common/types';
import { insertTextActionOutputSchema } from '../../../output-schemas';

export const insertTextAction = createAction({
  auth: googleDocsAuth,
  name: 'insert_text',
  classification: 'WRITE',
  displayName: 'Insert Text',
  description: 'Insert text into a Google Docs document at a position or at the end',
  audience: 'ai',
  aiMetadata: {
    description:
      'Inserts text into a Google Docs document. Writes into the document body, or into a header, footer or footnote when "segmentId" is set to the ID returned by Create Header, Create Footer or Create Footnote. If "index" is omitted the text is appended to the end of that segment; if "index" is provided the text is inserted at that character index — obtain a valid index from Get Document End Index first (indices cannot be guessed, must fall inside an existing paragraph, and must be below the body end index). Not idempotent: each call inserts the text again.',
    idempotent: false,
  },
  outputSchema: insertTextActionOutputSchema,
  props: {
    documentId: Property.ShortText({
      displayName: 'Document ID',
      description: 'The ID of the document to insert text into.',
      required: true,
    }),
    text: Property.LongText({
      displayName: 'Text',
      description: 'The text to insert.',
      required: true,
    }),
    segmentId: Property.ShortText({
      displayName: 'Segment ID',
      description:
        'The ID of a header, footer or footnote to write into, as returned by Create Header, Create Footer or Create Footnote. Leave empty to write into the document body.',
      required: false,
    }),
    index: Property.Number({
      displayName: 'Index',
      description:
        'Character index to insert at. Leave empty to append to the end of the document. Get a valid index from Get Document End Index.',
      required: false,
    }),
  },
  async run(context) {
    const { documentId, text, index } = context.propsValue;
    const segmentId = context.propsValue.segmentId || undefined;
    const { docs } = await googleDocsClient.create({ auth: context.auth });

    const request: docs_v1.Schema$Request =
      index === undefined || index === null
        ? { insertText: { text, endOfSegmentLocation: { segmentId } } }
        : { insertText: { text, location: { index, segmentId } } };

    try {
      await docs.documents.batchUpdate({
        documentId,
        requestBody: { requests: [request] },
      });
      return {
        success: true,
        documentId,
        insertedCharacters: text.length,
        mode: index === undefined || index === null ? 'append' : 'insert_at_index',
      };
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'insert text into' }));
    }
  },
});
