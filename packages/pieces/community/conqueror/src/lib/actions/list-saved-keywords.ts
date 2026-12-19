import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const listSavedKeywordsAction = createAction({
  auth: conquerorAuth,
  name: 'list_saved_keywords',
  classification: 'SEARCH',
  displayName: 'List Saved Keywords',
  description:
    'Lists the keywords saved to a project, with their cached metrics and tags.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists keywords saved to a Conqueror project, newest first, with cached search volume, difficulty, CPC and tags. Use it to read back a saved keyword list or a tagged segment; several tags match any of them. Free read from Conqueror, safe to retry.',
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    limit: Property.StaticDropdown({
      displayName: 'Limit',
      description: 'Maximum number of keywords to return.',
      required: false,
      defaultValue: 100,
      options: {
        options: [
          { label: '50', value: 50 },
          { label: '100', value: 100 },
          { label: '250', value: 250 },
        ],
      },
    }),
    search: Property.ShortText({
      displayName: 'Search',
      description: 'Only keywords containing this text, e.g. "seo".',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description:
        'Only keywords with any of these tags, e.g. "blog". Up to 20 tags.',
      required: false,
    }),
    outputFormat: conquerorCommon.outputFormat,
  },
  async run(context) {
    const { project, limit, search, tags, outputFormat } = context.propsValue;
    const tagList =
      tags && tags.length > 0
        ? conquerorCommon.toList({ values: tags, label: 'Tags', max: 20 })
        : [];
    const response = await conquerorCommon.apiCall<{
      rows: unknown[];
      totalCount: number;
    }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/keywords',
      }),
      queryParams: conquerorCommon.toQueryParams({
        limit,
        search,
        tags: tagList.length > 0 ? tagList.join(',') : undefined,
      }),
    });
    if (outputFormat === 'raw') {
      return response;
    }
    return conquerorCommon
      .asRecords(response.rows)
      .map((row) => conquerorCommon.flattenRow(row));
  },
});
