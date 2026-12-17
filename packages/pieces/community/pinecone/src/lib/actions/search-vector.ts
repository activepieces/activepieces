import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { pineconeClient } from '../common/client';
import type { QueryOptions, RecordSparseValues } from '../common/types';
import { pineconeAuth } from '../auth';
import { searchVectorOutputSchema } from '../output-schemas';

export const searchVectorAction = createAction({
  auth: pineconeAuth,
  name: 'search_vector',
  outputSchema: searchVectorOutputSchema,
  classification: 'SEARCH',
  displayName: 'Search Vectors',
  description: 'Find the vectors most similar to a vector or a stored vector ID.',
  audience: 'human',
  aiMetadata: { description: 'Runs a similarity search over a namespace of a Pinecone index, returning the top-K nearest vectors. The query can be supplied either as a raw query vector or as the ID of an existing stored vector to search by, selected via the query method, with an optional metadata filter to narrow matches. Use for semantic retrieval over stored embeddings. Requires the index name and a top-K between 1 and 10000. Idempotent read-only search.', idempotent: true },
  propertyGroups: [
    {
      key: 'index',
      display: 'section',
      label: 'Index',
      icon: 'inbox',
      props: ['indexName', 'namespace']
    },
    {
      key: 'query',
      display: 'section',
      label: 'Query',
      icon: 'filter',
      props: ['queryMethod', 'query_info', 'vector', 'id', 'sparseIndices', 'sparseValues']
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['topK', 'filter', 'includeValues', 'includeMetadata']
    }
  ],
  props: {
    indexName: Property.ShortText({
      displayName: 'Index Name',
      description: 'Name of the index, as shown in the Pinecone console.',
      placeholder: 'my-index',
      required: true,
      width: 'half'
    }),
    namespace: Property.ShortText({
      displayName: 'Namespace',
      description: 'Namespace inside the index. Clear it to use the default one.',
      placeholder: 'my-namespace',
      required: false,
      defaultValue: 'example-namespace',
      width: 'half'
    }),
    queryMethod: Property.StaticDropdown({
      displayName: 'Query Method',
      description: "Search with vector values, or with a stored vector's ID.",
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'By Vector', value: 'vector', description: 'Number list', icon: 'code' },
          { label: 'By ID', value: 'id', description: 'Stored vector', icon: 'inbox' }
        ]
      },
      defaultValue: 'vector'
    }),
    query_info: Property.MarkDown({
      value: 'By Vector uses Query Vector. By ID uses Query Vector ID.',
      variant: MarkdownVariant.INFO
    }),
    vector: Property.Array({
      displayName: 'Query Vector',
      description: 'Numbers to search with; count must match the index dimension.',
      required: false
    }),
    id: Property.ShortText({
      displayName: 'Query Vector ID',
      description: 'ID of a stored vector to search with.',
      placeholder: 'vec-1',
      required: false
    }),
    sparseIndices: Property.Array({
      displayName: 'Sparse Indices',
      description: 'Positions of the non-zero values, e.g. 1, 312, 822.',
      required: false
    }),
    sparseValues: Property.Array({
      displayName: 'Sparse Values',
      description: 'Values at those positions; same count as Sparse Indices.',
      required: false
    }),
    topK: Property.Number({
      displayName: 'Max Results',
      description: 'Matches to return; up to 10,000, or 1,000 with values or metadata.',
      required: true,
      defaultValue: 10
    }),
    filter: Property.Json({
      displayName: 'Metadata Filter',
      description: 'Pinecone filter, e.g. {"genre": {"$eq": "drama"}}.',
      required: false
    }),
    includeValues: Property.Checkbox({
      displayName: 'Include Values',
      description: "Return each match's vector numbers.",
      required: false,
      defaultValue: false
    }),
    includeMetadata: Property.Checkbox({
      displayName: 'Include Metadata',
      description: "Return each match's metadata fields.",
      required: false,
      defaultValue: false
    }),
    indexHost: Property.ShortText({
      displayName: 'Index Host',
      description: 'Skips the index lookup; copy it from the index page in the console.',
      placeholder: 'my-index-abc123.svc.aped-4627-b74a.pinecone.io',
      required: false,
      advanced: true
    })
  },
  async run(context) {
    const {
      indexName,
      indexHost,
      topK,
      namespace,
      queryMethod,
      vector,
      id,
      sparseIndices,
      sparseValues,
      filter,
      includeValues,
      includeMetadata
    } = context.propsValue;

    if (!indexName) {
      throw new Error('You must provide an index name to search vectors.');
    }

    if (!topK || topK < 1 || topK > 10000) {
      throw new Error('Max Results must be between 1 and 10,000.');
    }

    if (queryMethod === 'vector') {
      if (!vector || !Array.isArray(vector) || vector.length === 0) {
        throw new Error(
          'You must provide a query vector when using vector query method.'
        );
      }
    } else if (queryMethod === 'id') {
      if (!id || typeof id !== 'string' || id.length === 0 || id.length > 512) {
        throw new Error(
          'You must provide a valid vector ID (1-512 characters) when using ID query method.'
        );
      }
    }

    const pc = pineconeClient.create({ auth: context.auth });

    let queryRequest: QueryOptions | undefined;

    try {

      const index = indexHost
        ? pc.index({ name: indexName, host: indexHost })
        : pc.index({ name: indexName });

      let sparseVector: RecordSparseValues | undefined;

      if (sparseIndices && sparseValues) {
        if (!Array.isArray(sparseIndices) || !Array.isArray(sparseValues)) {
          throw new Error('Sparse indices and values must be arrays.');
        }
        if (sparseIndices.length !== sparseValues.length) {
          throw new Error(
            'Sparse indices and values arrays must have the same length.'
          );
        }

        sparseVector = {
          indices: sparseIndices.map((i) => Number(i)),
          values: sparseValues.map((v) => Number(v))
        };
      }

      const sharedQuery = {
        topK: topK,
        includeValues: includeValues || false,
        includeMetadata: includeMetadata || false,
        ...(sparseVector && { sparseVector }),
        ...(filter && { filter })
      };

      queryRequest =
        queryMethod === 'id' && id
          ? { ...sharedQuery, id }
          : { ...sharedQuery, vector: (vector ?? []).map((v) => Number(v)) };

      const queryResponse = namespace
        ? await index.namespace(namespace).query(queryRequest)
        : await index.query(queryRequest);

      const matches = queryResponse?.matches || [];
      const usage = queryResponse?.usage || { readUnits: 0 };

      return {
        success: true,
        indexName: indexName,
        namespace: queryResponse?.namespace || namespace || 'default',
        matches: matches,
        usage: usage,
        query: {
          topK: topK,
          method: queryMethod,
          ...(queryMethod === 'vector' && { vectorDimension: vector?.length }),
          ...(queryMethod === 'id' && { queryId: id }),
          ...(filter && { filter: filter })
        },
        summary: {
          matchCount: matches.length,
          topScore: matches.length > 0 ? matches[0]?.score : null,
          readUnits: usage.readUnits ?? 0
        },
        message: `Successfully found ${matches.length} matches`
      };
    } catch (caught) {
      return {
        success: false,
        error: 'Unknown Error',
        message:
          caught instanceof Error
            ? caught.message
            : 'An unexpected error occurred while searching vectors.',
        query: queryRequest ?? {},
        indexName: indexName,
        namespace: namespace || 'default'
      };
    }
  }
});
