import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { queryMetabaseApi } from '../common';
import { metabaseAuth } from '../..';
import { HttpMethod } from '@activepieces/pieces-common';
import { embedQuestionOutputSchema } from '../output-schemas';

interface MetabaseParam {
  id: string;
  slug: string;
  name?: string;
}

export const embedQuestion = createAction({
  name: 'embedQuestion',
  outputSchema: embedQuestionOutputSchema,
  classification: 'WRITE',
  auth: metabaseAuth,
  requireAuth: true,
  displayName: 'Embed Question',
  description:
    'Turn static embedding on or off for a question and set its filters.',
  audience: 'human',
  aiMetadata: {
    description:
      "Updates a Metabase question (card) by its ID to toggle static embedding on or off and set how each parameter is exposed in the embed (disabled, editable, or locked). Use when configuring a question for external embedding. This mutates the card's settings, but is idempotent — re-running with the same inputs leaves the card in the same configured state.",
    idempotent: true,
  },
  props: {
    questionId: Property.ShortText({
      displayName: 'Question ID',
      description: "The number after /question/ in the question's URL.",
      placeholder: '42',
      required: true,
    }),
    embeddingInfo: Property.MarkDown({
      value:
        'Static embedding must be turned on in Metabase under **Admin settings → Embedding**.',
      variant: MarkdownVariant.INFO,
    }),
    enableEmbedding: Property.Checkbox({
      displayName: 'Enable Embedding',
      description: 'Off turns embedding off for this question.',
      required: true,
      defaultValue: true,
      reveals: ['parameterSettings'],
    }),
    parameterSettings: Property.DynamicProperties<false, typeof metabaseAuth>({
      displayName: 'Filter Settings',
      auth: metabaseAuth,
      description: 'How each filter behaves in the embed.',
      required: false,
      refreshers: ['questionId', 'enableEmbedding'],
      props: async ({ auth, questionId, enableEmbedding }) => {
        if (!questionId || !enableEmbedding || !auth) {
          return {};
        }

        try {
          const card = await queryMetabaseApi(
            {
              endpoint: `card/${(questionId as string).split('-')[0]}`,
              method: HttpMethod.GET,
            },
            auth
          );

          const parameters = (card['parameters'] as MetabaseParam[]) || [];
          const props: Record<string, any> = {};

          const currentEmbeddingParams = card.embedding_params || {};

          parameters.forEach((param) => {
            const paramName = param.name || param.slug;
            const currentSetting =
              currentEmbeddingParams[param.slug] || 'disabled';

            props[param.slug] = Property.StaticDropdown({
              displayName: paramName,
              required: false,
              defaultValue: currentSetting,
              options: {
                options: [
                  { label: 'Disabled', value: 'disabled' },
                  { label: 'Editable', value: 'enabled' },
                  { label: 'Locked', value: 'locked' },
                ],
              },
            });
          });

          return props;
        } catch (error) {
          return {};
        }
      },
    }),
  },
  propertyGroups: [
    {
      key: 'question',
      display: 'section',
      label: 'Question',
      icon: 'file',
      props: ['questionId'],
    },
    {
      key: 'embedding',
      display: 'section',
      label: 'Embedding',
      icon: 'sliders',
      props: ['embeddingInfo', 'enableEmbedding'],
    },
  ],
  async run({ auth, propsValue }) {
    const questionId = propsValue.questionId.split('-')[0];

    const card = await queryMetabaseApi(
      { endpoint: `card/${questionId}`, method: HttpMethod.GET },
      auth
    );

    const parameters = (card['parameters'] as MetabaseParam[]) || [];

    const updatePayload = {
      ...card,
      enable_embedding: propsValue.enableEmbedding,
    };

    if (propsValue.parameterSettings && parameters.length > 0) {
      const embeddingParams: Record<string, string> = {};

      parameters.forEach((param) => {
        const paramSetting = propsValue.parameterSettings?.[
          param.slug
        ] as string;
        if (paramSetting) {
          embeddingParams[param.slug] = paramSetting;
        } else {
          embeddingParams[param.slug] = 'disabled';
        }
      });

      updatePayload.embedding_params = embeddingParams;
    }

    const response = await queryMetabaseApi(
      {
        endpoint: `card/${questionId}`,
        method: HttpMethod.PUT,
        body: updatePayload,
      },
      auth
    );

    if (response.error) {
      throw new Error(response.error);
    }

    return {
      success: true,
      message: propsValue.enableEmbedding
        ? 'Question embedding has been enabled successfully'
        : 'Question embedding has been disabled successfully',
      embeddingParams: propsValue.enableEmbedding
        ? updatePayload.embedding_params
        : {},
    };
  },
});
