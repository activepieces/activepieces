import { createAction, Property } from '@activepieces/pieces-framework';
import { metabaseAuth } from '../..';
import { queryMetabaseApi } from '../common';
import { HttpMethod } from '@activepieces/pieces-common';

export const getQuestionPngPreview = createAction({
  name: 'getQuestionPngPreview',
  classification: 'READ',
  auth: metabaseAuth,
  requireAuth: true,
  displayName: 'Get Question PNG Preview',
  description: 'Get a low-resolution PNG image of a Metabase question.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches a low-resolution PNG preview image of a saved Metabase question (card) by its ID and saves it as a file. Use when an agent needs a quick visual snapshot of a report rather than the underlying data rows. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    questionId: Property.ShortText({
      displayName: 'Question ID',
      description: "The number after /question/ in the question's URL.",
      placeholder: '42',
      required: true,
    }),
  },
  async run({ auth, propsValue, files }) {
    const questionId = propsValue.questionId.split('-')[0];

    const response = await queryMetabaseApi(
      {
        endpoint: `pulse/preview_card_png/${questionId}`,
        method: HttpMethod.GET,
        headers: {
          Accept: 'image/png',
        },
        responseType: 'arraybuffer',
      },
      auth
    );

    if (response.error) {
      throw new Error(response.error);
    }

    const fileUrl = await files.write({
      fileName: `metabase_question_${questionId}.png`,
      data: Buffer.from(response, 'base64'),
    });

    return {
      fileName: `metabase_question_${questionId}.png`,
      file: fileUrl,
    };
  },
});
