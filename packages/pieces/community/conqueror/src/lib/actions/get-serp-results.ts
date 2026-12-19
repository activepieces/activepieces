import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const getSerpResultsAction = createAction({
  auth: conquerorAuth,
  name: 'get_serp_results',
  classification: 'SEARCH',
  displayName: 'Get SERP Results',
  description: 'Gets live Google organic results for up to 10 keywords.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches live Google organic search results (rank, title, URL, domain, description) for 1 to 10 keywords. Use it to see who ranks for a query or to check competitors. Each keyword is a paid lookup billed to the workspace; nothing is saved, so a retry is safe but billed again.',
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    keywords: Property.Array({
      displayName: 'Keywords',
      description:
        'One to ten keywords, e.g. "keyword research tool". Each keyword is one paid lookup.',
      required: true,
    }),
    locationCode: conquerorCommon.locationCode,
    languageCode: conquerorCommon.languageCode,
    outputFormat: conquerorCommon.outputFormat,
  },
  async run(context) {
    const { project, keywords, locationCode, languageCode, outputFormat } =
      context.propsValue;
    const keywordList = conquerorCommon.toList({
      values: keywords,
      label: 'Keywords',
      max: 10,
    });
    const response = await conquerorCommon.apiCall<{ results: unknown[] }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/serp',
      }),
      body: {
        queries: keywordList.map((keyword) =>
          conquerorCommon.compact({ keyword, locationCode, languageCode })
        ),
      },
    });
    if (outputFormat === 'raw') {
      return response;
    }
    return conquerorCommon.flattenResults({
      results: response.results,
      key: 'keyword',
      rowsKey: 'items',
    });
  },
});
