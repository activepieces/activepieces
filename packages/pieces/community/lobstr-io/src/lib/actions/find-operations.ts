import { createAction, Property } from '@activepieces/pieces-framework';
import { lobstrIoAuth } from '../auth';
import { lobstrIoApi } from '../common';

const MAX_RESULTS = 10;

export const findOperations = createAction({
  auth: lobstrIoAuth,
  name: 'find_operations',
  classification: 'SEARCH',
  displayName: 'Find Operations',
  description: 'Finds the lobstr.io operations that return the data you need, with their price.',
  audience: 'both',
  aiMetadata: {
    description:
      'Search lobstr.io\'s catalog for the operations that return the data you need, from words such as "reviews of a restaurant on google maps", when you do not know an operation\'s ID. Free: it reads the catalog and runs nothing. Name the site and the thing you want; leave the query empty to list every operation.',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'What You Need',
      description: 'The site and the data, in words. For example: reviews of a restaurant on google maps. Leave empty to list every operation.',
      required: false,
    }),
  },
  async run(context) {
    const query = context.propsValue.query ?? '';
    const ranked = lobstrIoApi.rankOperations({ operations: await lobstrIoApi.getCatalog(), query });
    const operations = query.trim() ? ranked.slice(0, MAX_RESULTS) : ranked;
    return operations.map((operation) => ({
      id: operation.id,
      site: operation.site?.title ?? operation.source,
      title: operation.title ?? null,
      summary: operation.summary ?? null,
      credits_per_call: operation.price?.credits_per_call ?? null,
      url: `https://www.lobstr.io/store/${operation.id}`,
    }));
  },
});
