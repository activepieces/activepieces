import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const getRankedKeywordsAction = createAction({
  auth: conquerorAuth,
  name: 'get_ranked_keywords',
  classification: 'SEARCH',
  displayName: 'Get Ranked Keywords',
  description: 'Gets the keywords a domain or page ranks for in Google.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists the keywords a domain or a single page ranks for, with rank, URL, search volume, CPC, intent and estimated traffic. Use it for competitor or content gap research; for aggregate totals use Get Domain Overview. Paid lookup billed to the workspace; nothing is saved, so a retry is safe but billed again.',
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    target: Property.ShortText({
      displayName: 'Target',
      description:
        'A domain without https:// or www, e.g. "example.com", or a full page URL, e.g. "https://example.com/blog".',
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of keywords to return, from 1 to 100.',
      required: false,
      defaultValue: 50,
      min: 1,
      max: 100,
    }),
    sortBy: Property.StaticDropdown({
      displayName: 'Sort By',
      description: 'Order of the returned keywords.',
      required: false,
      defaultValue: 'search_volume',
      options: {
        options: [
          { label: 'Search Volume', value: 'search_volume' },
          { label: 'Rank', value: 'rank' },
          { label: 'Traffic Estimate', value: 'traffic_estimate' },
          { label: 'CPC', value: 'cpc' },
        ],
      },
    }),
    maxRank: Property.Number({
      displayName: 'Max Rank',
      description:
        'Only keywords ranking at this position or better, from 1 to 100, e.g. 10 for page one.',
      required: false,
      min: 1,
      max: 100,
    }),
    minSearchVolume: Property.Number({
      displayName: 'Min Search Volume',
      description:
        'Only keywords with at least this monthly search volume, e.g. 100.',
      required: false,
      min: 0,
    }),
    includeSubdomains: Property.Checkbox({
      displayName: 'Include Subdomains',
      description:
        'Include subdomains of a domain target. When left unset, subdomains are included for domains and not for page URLs.',
      required: false,
    }),
    offset: Property.Number({
      displayName: 'Offset',
      description: 'Number of keywords to skip, for paging, from 0 to 1000.',
      required: false,
      min: 0,
      max: 1000,
    }),
    locationCode: conquerorCommon.locationCode,
    languageCode: conquerorCommon.languageCode,
    outputFormat: conquerorCommon.outputFormat,
  },
  async run(context) {
    const {
      project,
      target,
      limit,
      sortBy,
      maxRank,
      minSearchVolume,
      includeSubdomains,
      offset,
      locationCode,
      languageCode,
      outputFormat,
    } = context.propsValue;
    const response = await conquerorCommon.apiCall<{
      keywords: unknown[];
      totalCount: number | null;
    }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/domain/ranked-keywords',
      }),
      body: conquerorCommon.compact({
        target,
        limit,
        sortBy,
        maxRank,
        minSearchVolume,
        includeSubdomains,
        offset,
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
