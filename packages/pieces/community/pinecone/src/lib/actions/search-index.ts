import { createAction, Property } from '@activepieces/pieces-framework';
import { pineconeApi } from '../common/api';
import { pineconeAuth } from '../auth';
import { searchIndexOutputSchema } from '../output-schemas';

export const searchIndexAction = createAction({
  auth: pineconeAuth,
  name: 'search_index',
  outputSchema: searchIndexOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Indexes',
  description: 'List your indexes, or look one up by its exact name.',
  audience: 'human',
  aiMetadata: { description: 'Discovers indexes in the connected Pinecone project, operating in one of two modes: list all indexes (optionally narrowed by a case-insensitive partial name filter) or describe one specific index by its exact name. Use to enumerate available indexes or confirm an index exists and inspect its configuration before other operations. Idempotent read-only lookup.', idempotent: true },
  props: {
    searchMode: Property.StaticDropdown({
      displayName: 'Search Mode',
      display: 'cards',
      description: 'List every index, or look up one by name.',
      required: true,
      options: {
        options: [
          {
            label: 'List All',
            value: 'list',
            description: 'Filter by name',
            icon: 'filter'
          },
          {
            label: 'Find One',
            value: 'find',
            description: 'Exact name',
            icon: 'inbox'
          }
        ]
      },
      defaultValue: 'list'
    }),
    indexName: Property.ShortText({
      displayName: 'Index Name',
      description: 'Exact index name. Used with Find One.',
      placeholder: 'my-index',
      required: false
    }),
    nameFilter: Property.ShortText({
      displayName: 'Name Filter',
      description: 'Part of the name to match. Used with List All.',
      placeholder: 'prod',
      required: false
    })
  },
  async run(context) {
    const { searchMode, indexName, nameFilter } = context.propsValue;

    if (searchMode === 'find' && !indexName) {
      throw new Error('You must provide an index name when using Find One mode.');
    }

    try {
      if (searchMode === 'find' && indexName) {
        const indexDetails = await pineconeApi.describeLegacyIndex({ auth: context.auth, indexName });
        
        return {
          success: true,
          mode: 'find',
          searchTerm: indexName,
          found: true,
          index: indexDetails,
          message: `Successfully found index: ${indexName}`
        };
      } else {
        const indexList = await pineconeApi.listLegacyIndexes({ auth: context.auth });
        const allIndexes = indexList.indexes || [];

        let filteredIndexes = allIndexes;
        if (nameFilter) {
          const filter = nameFilter.toLowerCase();
          filteredIndexes = allIndexes.filter(index => 
            index.name.toLowerCase().includes(filter)
          );
        }

        return {
          success: true,
          mode: 'list',
          ...(nameFilter && { filter: nameFilter }),
          indexes: filteredIndexes,
          totalCount: allIndexes.length,
          filteredCount: filteredIndexes.length,
          summary: {
            total: allIndexes.length,
            returned: filteredIndexes.length,
            ...(nameFilter && { filtered: true })
          },
          message: nameFilter 
            ? `Found ${filteredIndexes.length} indexes matching "${nameFilter}" out of ${allIndexes.length} total`
            : `Successfully listed ${allIndexes.length} indexes`
        };
      }
    } catch (caught) {
      return {
        success: false,
        error: 'Unknown Error',
        message: caught instanceof Error 
          ? caught.message 
          : 'An unexpected error occurred while searching indexes.'
      };
    }
  }
});
