import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { randomUUID } from 'crypto';

import { qdrantAuth } from '../auth';
import { qdrantClient } from '../common/client';
import { qdrantProps } from '../common/props';
import type { QdrantDistance } from '../common/types';
import { qdrantUtils } from '../common/utils';
import { qdrantUpdateResultOutputSchema } from '../output-schemas';

export const addPointsToCollection = createAction({
  auth: qdrantAuth,
  requireAuth: true,
  name: 'add_points_to_collection',
  outputSchema: qdrantUpdateResultOutputSchema,
  classification: 'WRITE',
  displayName: 'Add Points to Collection',
  description:
    'Add embeddings as points, creating the collection if needed.',
  audience: 'human',
  aiMetadata: {
    description:
      'Upsert one or more points (vectors plus optional payload) into a Qdrant collection, auto-creating the collection with the chosen distance metric if it does not yet exist. Use to load embeddings into a vector store. Embeddings are passed as a file and must all share the same dimensionality. Not idempotent: when point ids are omitted they are randomly generated, so each call appends new points; supply stable ids to overwrite the same points instead.',
    idempotent: false,
  },
  props: {
    collectionName: qdrantProps.collectionName({ required: true }),
    embeddings: Property.File({
      displayName: 'Embeddings',
      description: 'File holding one embedding or a JSON array of them.',
      required: true,
    }),
    embeddingsIds: Property.Array({
      displayName: 'Point IDs',
      description: 'One ID per embedding. Leave empty to generate IDs.',
      required: false,
    }),
    distance: Property.StaticDropdown<QdrantDistance, true>({
      displayName: 'Distance Metric',
      description:
        'How similarity is measured. Use what your model recommends.',
      display: 'cards',
      defaultValue: 'Cosine',
      options: {
        options: [
          { label: 'Cosine', value: 'Cosine', description: 'By angle' },
          { label: 'Euclidean', value: 'Euclid', description: 'By distance' },
          { label: 'Dot Product', value: 'Dot', description: 'By product' },
        ],
      },
      required: true,
    }),
    payload: Property.Json({
      displayName: 'Payload',
      description: 'JSON data stored with every point.',
      required: false,
    }),
    storage: Property.StaticDropdown({
      displayName: 'Storage',
      description: 'Where the new collection keeps its data.',
      options: {
        options: [
          { label: 'On Disk', value: 'Disk' },
          { label: 'In Memory', value: 'Memory' },
        ],
      },
      defaultValue: 'Disk',
      required: false,
    }),
    newCollectionInfo: Property.MarkDown({
      value:
        'Distance Metric and Storage apply only when the collection does not exist yet.',
      variant: MarkdownVariant.INFO,
    }),
  },
  propertyGroups: [
    {
      key: 'points',
      display: 'section',
      label: 'Points',
      icon: 'file',
      props: ['collectionName', 'embeddings', 'embeddingsIds', 'payload'],
    },
    {
      key: 'newCollection',
      display: 'section',
      label: 'New Collection',
      icon: 'sliders',
      props: ['newCollectionInfo', 'distance', 'storage'],
    },
  ],
  run: async ({ auth, propsValue }) => {
    const client = qdrantClient.create({ auth });
    const embeddings = qdrantUtils.decodeEmbeddings({
      data: propsValue.embeddings.data,
    });

    const numberOfEmbeddings = embeddings.length;
    const embeddingsLen = embeddings[0].length;

    for (const embedding of embeddings) {
      if (embedding.length != embeddingsLen)
        throw new Error(
          'Embeddings must have the same length (=number of dimensions)'
        );
    }

    const embeddingsIds = (propsValue.embeddingsIds ?? []).map(
      (id) => qdrantUtils.parsePointId({ id })
    );

    const autoEmbeddingsIds = embeddingsIds.length === 0;

    if (!autoEmbeddingsIds && embeddingsIds.length !== numberOfEmbeddings)
      throw new Error(
        'The number of embeddings Ids and the number of embeddings must be the same'
      );

    const payload = propsValue.payload ?? {};
    const points = [];

    for (let i = 0; i < numberOfEmbeddings; i++) {
      const localPayload = { ...payload };
      points.push({
        id: autoEmbeddingsIds ? randomUUID() : embeddingsIds[i],
        payload: localPayload,
        vector: Array.from(embeddings[i]),
      });
    }

    const { collections } = await client.getCollections();
    const collectionName = propsValue.collectionName;
    const collectionExists =
      collections.some((collection) => collection.name === collectionName) ||
      (await client.getAliases()).aliases.some(
        (alias) => alias.alias_name === collectionName
      );
    if (!collectionExists) {
      await client.createCollection(collectionName, {
        vectors: {
          size: embeddingsLen,
          distance: propsValue.distance,
          on_disk: propsValue.storage === 'Disk',
        },
        on_disk_payload: propsValue.storage === 'Disk',
      });
    }

    const response = await client.upsert(collectionName, {
      points,
      wait: true,
    });

    return response;
  },
});
