import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const researchKeywordsAction = createAction({
  auth: conquerorAuth,
  name: 'research_keywords',
  classification: 'SEARCH',
  displayName: 'Research Keywords',
  description:
    'Finds related keyword ideas with search volume, difficulty and CPC for up to 5 seed keywords.',
  audience: 'both',
  aiMetadata: {
    description:
      'Discovers related keyword ideas for 1 to 5 seed keywords, each with monthly search volume, keyword difficulty (0-100), CPC and intent. Use it to expand a topic into new keywords; to score keywords you already have, use Get Keyword Metrics instead. Each seed is a paid lookup billed to the workspace; nothing is saved, so a retry is safe but billed again.',
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    seeds: Property.Array({
      displayName: 'Seed Keywords',
      description:
        'One to five seed keywords, e.g. "seo tools". Each seed is one paid lookup.',
      required: true,
    }),
    resultLimit: Property.StaticDropdown({
      displayName: 'Results per Seed',
      description: 'Maximum keyword ideas returned for each seed.',
      required: false,
      defaultValue: 150,
      options: {
        options: [
          { label: '150', value: 150 },
          { label: '300', value: 300 },
          { label: '500', value: 500 },
        ],
      },
    }),
    includeClickstreamData: Property.Checkbox({
      displayName: 'Include Clickstream Data',
      description:
        'Refine search volumes with clickstream data. Doubles the credit cost of each seed.',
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
      seeds,
      resultLimit,
      includeClickstreamData,
      locationCode,
      languageCode,
      outputFormat,
    } = context.propsValue;
    const seedList = conquerorCommon.toList({
      values: seeds,
      label: 'Seed Keywords',
      max: 5,
    });
    const response = await conquerorCommon.apiCall<{ results: unknown[] }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/keywords/research',
      }),
      body: conquerorCommon.compact({
        seeds: seedList.map((seed) =>
          conquerorCommon.compact({ seed, locationCode, languageCode })
        ),
        resultLimit,
        includeClickstreamData,
      }),
    });
    if (outputFormat === 'raw') {
      return response;
    }
    return conquerorCommon.flattenResults({
      results: response.results,
      key: 'seed',
      rowsKey: 'rows',
    });
  },
});
