import { createAction, Property } from '@activepieces/pieces-framework';
import { queryMetabaseApi } from '../common';
import { metabaseAuth } from '../..';
import { HttpMethod } from '@activepieces/pieces-common';
import { getDashboardQuestionsOutputSchema } from '../output-schemas';

interface MetabaseParam {
  id: string;
  name?: string;
  slug?: string;
  type?: string;
  values_source_config?: {
    values?: unknown[];
  };
}
interface CardResult {
  name: string;
  data?: unknown;
  error?: string;
}
interface DashboardParameter {
  id: string;
  name: string;
  slug: string;
  type: string;
  possible_values?: unknown[];
}

interface DashboardResult {
  dashboard_name: string;
  available_parameters: DashboardParameter[];
  cards_results: Record<string, CardResult>;
}

export const getDashboardQuestions = createAction({
  name: 'getDashboardQuestions',
  outputSchema: getDashboardQuestionsOutputSchema,
  classification: 'READ',
  auth: metabaseAuth,
  requireAuth: true,
  displayName: 'Get Dashboard Questions',
  description:
    'Run every question on a dashboard and return all their results.',
  audience: 'both',
  aiMetadata: {
    description:
      "Runs every question (card) on a Metabase dashboard, identified by dashboard ID, and returns all of their results plus the dashboard's available parameters in one consolidated response. Use to retrieve data from an entire dashboard at once rather than fetching cards individually. Optionally pass a parameters object (keyed by parameter slug) applied across all cards. Read-only and idempotent.",
    idempotent: true,
  },
  props: {
    dashboardId: Property.ShortText({
      displayName: 'Dashboard ID',
      description: "The number after /dashboard/ in the dashboard's URL.",
      placeholder: '7',
      required: true,
    }),
    parameters: Property.Object({
      displayName: 'Filter Values',
      description:
        'Values keyed by filter slug, sent to each question that uses it.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'dashboard',
      display: 'section',
      label: 'Dashboard',
      icon: 'file',
      props: ['dashboardId'],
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
    const dashboardId = propsValue.dashboardId.split('-')[0];

    const dashboardData = await queryMetabaseApi(
      { endpoint: `dashboard/${dashboardId}`, method: HttpMethod.GET },
      auth
    );

    if (dashboardData.error) {
      throw new Error(`Error fetching dashboard: ${dashboardData.error}`);
    }

    const dashboardParameters = dashboardData.parameters || [];

    const result: DashboardResult = {
      dashboard_name: dashboardData.name || 'Unknown Dashboard',
      available_parameters: dashboardParameters.map((param: MetabaseParam) => ({
        id: param.id,
        name: param.name || 'Unknown',
        slug: param.slug || '',
        type: param.type || '',
        possible_values: param.values_source_config?.values || [],
      })),
      cards_results: {},
    };

    for (const dashcard of dashboardData.dashcards || []) {
      const cardId = dashcard.card_id;
      const dashcardId = dashcard.id;

      if (!cardId) continue;

      let cardName = 'Unknown';
      if (dashcard.card && typeof dashcard.card === 'object') {
        cardName = dashcard.card.name || `Card ${cardId}`;
      }

      const cardParameters = [];

      if (propsValue.parameters && dashcard.parameter_mappings) {
        for (const mapping of dashcard.parameter_mappings) {
          const paramId = mapping.parameter_id;

          const dashParam = dashboardParameters.find(
            (p: { id: string }) => p.id === paramId
          );

          if (
            dashParam &&
            dashParam.slug &&
            propsValue.parameters[dashParam.slug] !== undefined
          ) {
            cardParameters.push({
              id: paramId,
              target: mapping.target,
              type: dashParam.type,
              value: propsValue.parameters[dashParam.slug],
            });
          }
        }
      }

      try {
        const cardResult = await queryMetabaseApi(
          {
            endpoint: `dashboard/${dashboardId}/dashcard/${dashcardId}/card/${cardId}/query/json`,
            method: HttpMethod.POST,
            body: {
              parameters: cardParameters,
            },
          },
          auth
        );

        const cardIdStr = String(cardId);
        result.cards_results[cardIdStr] = {
          name: cardName,
          data: cardResult,
        };
      } catch (error: unknown) {
        let errorMessage = 'Unknown error';

        if (
          error &&
          typeof error === 'object' &&
          'message' in error &&
          typeof error.message === 'string'
        ) {
          errorMessage = error.message;
        }

        const cardIdStr = String(cardId);
        result.cards_results[cardIdStr] = {
          name: cardName,
          error: `Failed to execute: ${errorMessage}`,
        };
      }
    }

    return result;
  },
});
