import { createAction, Property } from '@activepieces/pieces-framework';
import { queryMetabaseApi } from '../common';
import { metabaseAuth } from '../..';
import { HttpMethod } from '@activepieces/pieces-common';
import { getQuestionOutputSchema } from '../output-schemas';

interface MetabaseParam {
  id: string;
  target: unknown[];
  type: string[];
  slug: string;
}

export const getQuestion = createAction({
  name: 'getQuestion',
  outputSchema: getQuestionOutputSchema,
  classification: 'READ',
  auth: metabaseAuth,
  requireAuth: true,
  displayName: 'Get Question',
  description: 'Run a saved Metabase question and return its rows.',
  audience: 'human',
  aiMetadata: {
    description:
      'Runs a saved Metabase question (card) by its ID and returns the query result rows. Use to pull live data from an existing report rather than writing raw SQL. Optionally pass a parameters object (keyed by parameter slug) to filter the query; slugs not defined on the card are ignored. Read-only and idempotent — re-running with the same inputs re-executes the query without side effects.',
    idempotent: true,
  },
  props: {
    questionId: Property.ShortText({
      displayName: 'Question ID',
      description: "The number after /question/ in the question's URL.",
      placeholder: '42',
      required: true,
    }),
    parameters: Property.Object({
      displayName: 'Filter Values',
      description:
        'Values keyed by filter slug. Slugs the question lacks are ignored.',
      required: false,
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
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['parameters'],
    },
  ],
  async run({ auth, propsValue }) {
    const questionId = propsValue.questionId.split('-')[0];
    const card = await queryMetabaseApi(
      { endpoint: `card/${questionId}`, method: HttpMethod.GET },
      auth
    );
    const parameters = card['parameters'] as MetabaseParam[];

    const response = await queryMetabaseApi(
      {
        endpoint: `card/${questionId}/query`,
        method: HttpMethod.POST,
        body: {
          collection_preview: false,
          ignore_cache: false,
          parameters: parameters
            .filter(
              (param) =>
                propsValue.parameters &&
                propsValue.parameters[param.slug] !== undefined
            )
            .map((param) => {
              return {
                id: param.id,
                target: param.target,
                type: param.type,
                value:
                  propsValue.parameters && propsValue.parameters[param.slug],
              };
            }),
        },
      },
      auth
    );
    if (response.error) {
      throw new Error(response.error);
    } else {
      return response;
    }
  },
});
