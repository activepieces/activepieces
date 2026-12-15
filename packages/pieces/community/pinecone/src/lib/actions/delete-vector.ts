import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { pineconeClient } from '../common/client';
import { pineconeAuth } from '../auth';
import { deleteVectorOutputSchema } from '../output-schemas';

export const deleteVectorAction = createAction({
  auth: pineconeAuth,
  name: 'delete_vector',
  outputSchema: deleteVectorOutputSchema,
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Vectors',
  description: 'Delete vectors by ID, by filter, or all in a namespace.',
  audience: 'human',
  aiMetadata: { description: 'Removes vectors from a namespace of a Pinecone index, with a delete mode selecting whether to delete a single ID, a list of IDs, all vectors in the namespace, or only vectors matching a metadata filter. Use to permanently remove embeddings; deleting all requires an explicit confirmation flag. Not idempotent: it mutates index contents, and filter/delete-all modes remove whatever currently matches on each call.', idempotent: false },
  propertyGroups: [
    {
      key: 'index',
      display: 'section',
      label: 'Index',
      icon: 'inbox',
      props: ['indexName', 'namespace']
    },
    {
      key: 'delete',
      display: 'section',
      label: 'Delete',
      icon: 'trash',
      props: ['delete_info', 'deleteMode', 'id', 'ids', 'confirmDeleteAll', 'filter']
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
    delete_info: Property.MarkDown({
      value: 'Deleted vectors cannot be recovered. One Vector uses Vector ID, Many Vectors uses Vector IDs, All Vectors needs Confirm Delete All, By Filter uses Metadata Filter.',
      variant: MarkdownVariant.INFO
    }),
    deleteMode: Property.StaticDropdown({
      displayName: 'Delete Mode',
      description: 'Which vectors to delete.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'One Vector', value: 'one', description: 'By ID', icon: 'text' },
          { label: 'Many Vectors', value: 'many', description: 'List of IDs', icon: 'code' },
          { label: 'All Vectors', value: 'all', description: 'Every vector', icon: 'trash' },
          { label: 'By Filter', value: 'filter', description: 'Metadata match', icon: 'filter' }
        ]
      },
      defaultValue: 'one'
    }),
    id: Property.ShortText({
      displayName: 'Vector ID',
      description: 'ID of the vector, up to 512 characters.',
      placeholder: 'vec-1',
      required: false
    }),
    ids: Property.Array({
      displayName: 'Vector IDs',
      description: 'IDs of the vectors, one per item.',
      required: false
    }),
    confirmDeleteAll: Property.Checkbox({
      displayName: 'Confirm Delete All',
      description: 'Turn on to allow deleting every vector in the namespace.',
      required: false,
      defaultValue: false
    }),
    filter: Property.Json({
      displayName: 'Metadata Filter',
      description: 'Pinecone filter, e.g. {"genre": {"$eq": "drama"}}.',
      required: false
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
      namespace,
      deleteMode,
      id,
      ids,
      confirmDeleteAll,
      filter
    } = context.propsValue;

    if (!indexName) {
      throw new Error('You must provide an index name to delete vectors.');
    }

    const pc = pineconeClient.create({ auth: context.auth });

    try {

      const index = indexHost
        ? pc.index({ name: indexName, host: indexHost })
        : pc.index({ name: indexName });


      const ns = namespace ? index.namespace(namespace) : index;

      let deletedCount = 0;
      let operation = '';

      if (deleteMode === 'one') {

        if (!id) {
          throw new Error(
            'You must provide a vector ID for single vector deletion.'
          );
        }

        await ns.deleteOne({ id });
        deletedCount = 1;
        operation = `Deleted vector with ID: ${id}`;
      } else if (deleteMode === 'many') {

        if (!ids || !Array.isArray(ids) || ids.length === 0) {
          throw new Error(
            'You must provide an array of vector IDs for multiple vector deletion.'
          );
        }

        const recordIds = ids.map((recordId) => String(recordId));
        await ns.deleteMany({ ids: recordIds });
        deletedCount = ids.length;
        operation = `Deleted ${ids.length} vectors with IDs: ${recordIds.join(', ')}`;
      } else if (deleteMode === 'all') {
        if (!confirmDeleteAll) {
          throw new Error(
            'You must confirm deletion by checking "Confirm Delete All" to delete all vectors in the namespace.'
          );
        }

        await ns.deleteAll();
        operation = `Deleted ALL vectors in namespace: ${
          namespace || 'default'
        }`;
      } else if (deleteMode === 'filter') {

        if (!filter) {
          throw new Error(
            'You must provide a metadata filter for filter-based deletion.'
          );
        }

        await ns.deleteMany({ filter });
        operation = `Deleted vectors matching filter: ${JSON.stringify(filter)}`;
      }

      return {
        success: true,
        indexName: indexName,
        namespace: namespace || 'default',
        deleteMode: deleteMode,
        operation: operation,
        ...(deletedCount > 0 && { deletedCount }),
        message: `Successfully completed delete operation: ${operation}`
      };
    } catch (caught) {
      return {
        success: false,
        error: 'Unknown Error',
        message: caught instanceof Error ? caught.message : 'An unexpected error occurred while deleting vectors.',
        indexName: indexName,
        namespace: namespace || 'default',
      };
    }
  }
});
