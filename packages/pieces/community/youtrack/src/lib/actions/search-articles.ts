import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { youtrackAuth } from '../auth';
import { ARTICLE_FIELDS, articleRow, LIST_LIMIT_DEFAULT, LIST_LIMIT_MAX } from '../common';
import { youtrackClient } from '../common/client';
import { searchArticlesActionOutputSchema } from '../output-schemas';

export const searchArticlesAction = createAction({
  auth: youtrackAuth,
  name: 'search_articles',
  classification: 'SEARCH',
  outputSchema: searchArticlesActionOutputSchema,
  displayName: 'Search Articles',
  description: 'Searches Knowledge Base articles.',
  audience: 'both',
  aiMetadata: {
    description:
      `Search YouTrack Knowledge Base articles by text (leave empty to list articles), returning ID, readable ID, summary, project, parent article, reporter and timestamps (no content; use Get Article for the content). Returns items plus hasMore; Skip and Limit count matching articles. With search text, at most the first ${youtrackClient.SEARCH_MAX_ROWS} articles are checked, and scanLimitReached is true when more were not checked (use more specific words). Read-only and idempotent.`,
    idempotent: true,
  },
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Articles to find', icon: 'text', props: ['info', 'query'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit', 'skip'] },
  ],
  props: {
    info: Property.MarkDown({ variant: MarkdownVariant.INFO, value: `A search checks the first ${youtrackClient.SEARCH_MAX_ROWS} articles. **Scan Limit Reached** in the output is true when there were more.` }),
    query: Property.ShortText({ displayName: 'Search', description: 'Words in the title or text. Empty lists all articles.', required: false }),
    limit: Property.Number({ displayName: 'Limit', description: `Up to ${LIST_LIMIT_MAX}. Empty returns ${LIST_LIMIT_DEFAULT}.`, required: false, width: 'half' }),
    skip: Property.Number({ displayName: 'Skip', description: 'Skip this many to read the next page.', required: false, width: 'half' }),
  },
  async run(context) {
    const search = youtrackClient.optionalText(context.propsValue.query);
    const limit = youtrackClient.boundedLimit({ value: context.propsValue.limit, fallback: LIST_LIMIT_DEFAULT, max: LIST_LIMIT_MAX });
    if (search === undefined) {
      const { items, hasMore } = await youtrackClient.listPage({
        auth: context.auth,
        path: '/articles',
        query: { fields: ARTICLE_FIELDS },
        limit,
        skip: context.propsValue.skip,
        operation: 'search articles',
      });
      return { items: items.map(articleRow), hasMore, scanLimitReached: false };
    }
    const { items, hasMore, scanLimitReached } = await youtrackClient.searchPage({
      auth: context.auth,
      path: '/articles',
      query: { fields: `${ARTICLE_FIELDS},content`, query: search },
      limit,
      skip: context.propsValue.skip,
      matches: (row) => youtrackClient.matchesSearchText({ row, text: search, keys: ['summary', 'content', 'idReadable'] }),
      operation: 'search articles',
    });
    return { items: items.map(articleRow), hasMore, scanLimitReached };
  },
});
