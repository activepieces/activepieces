import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { pineconeClient } from '../common/client';
import type { RecordMetadata, UpdateOptions } from '../common/types';
import { pineconeAuth } from '../auth';
import { updateVectorOutputSchema } from '../output-schemas';

export const updateVectorAction = createAction({
  auth: pineconeAuth,
  name: 'update_vector',
  outputSchema: updateVectorOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Vector',
  description: "Change a vector's values or some of its metadata fields.",
  audience: 'human',
  aiMetadata: { description: 'Updates an existing vector identified by ID in a Pinecone namespace, overwriting any of its dense values, sparse values, or metadata that are provided. Use to modify a stored vector in place rather than to add new ones (use Upsert Vector for that). Requires the index name and a vector ID (1-512 chars). Idempotent: keyed on the vector ID, so repeating the same call leaves the record in the same state.', idempotent: true },
  propertyGroups: [
    {
      key: 'vector',
      display: 'section',
      label: 'Vector',
      icon: 'inbox',
      props: ['indexName', 'namespace', 'id']
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['changes_info', 'values', 'sparseIndices', 'sparseValues', 'metadata']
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
    id: Property.ShortText({
      displayName: 'Vector ID',
      description: 'ID of the vector, up to 512 characters.',
      placeholder: 'vec-1',
      required: true
    }),
    changes_info: Property.MarkDown({
      value: 'Fields left empty keep their current value. Metadata fields you set are added or replaced; others stay.',
      variant: MarkdownVariant.INFO
    }),
    values: Property.Array({
      displayName: 'Vector Values',
      description: 'New numbers for the vector; count must match the index dimension.',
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
    metadata: Property.Array({
      displayName: 'Metadata',
      description: 'Fields to add or replace on the vector.',
      required: false,
      properties: {
        key: Property.ShortText({
          displayName: 'Key',
          description: 'Metadata field name.',
          placeholder: 'genre',
          required: true
        }),
        value: Property.ShortText({
          displayName: 'Value',
          description: 'New value for the field.',
          placeholder: 'drama',
          required: true
        })
      }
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
      id,
      namespace,
      values,
      sparseIndices,
      sparseValues,
      metadata
    } = context.propsValue;

    if (!indexName) {
      throw new Error('You must provide an index name to update a vector.');
    }

    if (!id || typeof id !== 'string' || id.length === 0 || id.length > 512) {
      throw new Error(
        'Vector ID is required and must be a string with length 1-512 characters.'
      );
    }

    const pc = pineconeClient.create({ auth: context.auth });

    try {

      const index = indexHost
        ? pc.index({ name: indexName, host: indexHost })
        : pc.index({ name: indexName });

      const updateRequest: UpdateOptions = {
        id: id
      };

      if (values && Array.isArray(values) && values.length > 0) {
        updateRequest.values = values.map((v) => Number(v));
      }

      if (sparseIndices && sparseValues) {
        if (!Array.isArray(sparseIndices) || !Array.isArray(sparseValues)) {
          throw new Error('Sparse indices and values must be arrays.');
        }
        if (sparseIndices.length !== sparseValues.length) {
          throw new Error(
            'Sparse indices and values arrays must have the same length.'
          );
        }

        updateRequest.sparseValues = {
          indices: sparseIndices.map((i) => Number(i)),
          values: sparseValues.map((v) => Number(v))
        };
      }

      if (metadata && Array.isArray(metadata) && metadata.length > 0) {
        const metadataObj: RecordMetadata = {};
        for (const item of metadata) {
          const metaItem = typeof item === 'object' && item !== null ? item : {};
          const key = String('key' in metaItem ? metaItem.key : undefined);
          const value = 'value' in metaItem ? metaItem.value : undefined;
          const numValue = Number(value);
          metadataObj[key] = isNaN(numValue) ? String(value) : numValue;
        }
        updateRequest.metadata = metadataObj;
      }

      namespace
        ? await index.namespace(namespace).update(updateRequest)
        : await index.update(updateRequest);

      return {
        success: true,
        indexName: indexName,
        namespace: namespace || 'default',
        vectorId: id,
        updatedFields: {
          ...(updateRequest.values && {
            values: `${updateRequest.values.length} values`
          }),
          ...(updateRequest.sparseValues && {
            sparseValues: `${updateRequest.sparseValues.indices.length} sparse values`
          }),
          ...(updateRequest.metadata && {
            metadata:
              Object.keys(updateRequest.metadata).length + ' metadata fields'
          })
        },
        message: `Successfully updated vector '${id}'`
      };
    } catch (caught) {
      return {
        success: false,
        error: 'Unknown Error',
        message:
          caught instanceof Error
            ? caught.message
            : 'An unexpected error occurred while updating the vector.',
        vectorId: id,
        indexName: indexName
      };
    }
  }
});
