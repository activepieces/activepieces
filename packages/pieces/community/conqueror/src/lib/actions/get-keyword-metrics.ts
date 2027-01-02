import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const getKeywordMetricsAction = createAction({
  auth: conquerorAuth,
  name: 'get_keyword_metrics',
  classification: 'READ',
  displayName: 'Get Keyword Metrics',
  description:
    'Gets search volume, difficulty, CPC, intent and monthly trends for up to 700 keywords.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns search volume, keyword difficulty (0-100), CPC, competition, intent and monthly trends for up to 700 keywords you already have. Use it to score or prioritize a known keyword list; to discover new ideas, use Research Keywords instead. One paid lookup billed to the workspace; nothing is saved, so a retry is safe but billed again.',
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    keywords: Property.Array({
      displayName: 'Keywords',
      description:
        'Keywords to get metrics for, up to 700, each at most 80 characters, e.g. "best seo tools".',
      required: true,
    }),
    includeMonthlyTrends: Property.Checkbox({
      displayName: 'Include Monthly Trends',
      description: 'Include monthly search volume for the last 12 months.',
      required: false,
      defaultValue: true,
    }),
    includeClickstreamData: Property.Checkbox({
      displayName: 'Include Clickstream Data',
      description:
        'Refine search volumes with clickstream data. Doubles the credit cost.',
      required: false,
      defaultValue: false,
    }),
    locationCode: conquerorCommon.locationCode,
    languageCode: conquerorCommon.languageCode,
    outputFormat: conquerorCommon.outputFormat,
  },
  async run(context) {
    const {
      project,
      keywords,
      includeMonthlyTrends,
      includeClickstreamData,
      locationCode,
      languageCode,
      outputFormat,
    } = context.propsValue;
    const response = await conquerorCommon.apiCall<{ keywords: unknown[] }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/keywords/metrics',
      }),
      body: conquerorCommon.compact({
        keywords: conquerorCommon.toList({
          values: keywords,
          label: 'Keywords',
          max: 700,
        }),
        includeMonthlyTrends,
        includeClickstreamData,
        locationCode,
        languageCode,
      }),
    });
    if (outputFormat === 'raw') {
      return response;
    }
    return conquerorCommon
      .asRecords(response.keywords)
      .map((row) => conquerorCommon.flattenRow(row));
  },
});
