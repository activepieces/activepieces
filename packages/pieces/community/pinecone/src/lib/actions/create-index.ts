import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { pineconeApi } from '../common/api';
import type { PineconeLegacyCreateIndexRequest, PineconeLegacyIndexSpec } from '../common/types';
import { pineconeAuth } from '../auth';
import { createIndexOutputSchema } from '../output-schemas';

export const createIndexAction = createAction({
  auth: pineconeAuth,
  name: 'create_index',
  outputSchema: createIndexOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Index',
  description: 'Create a serverless or pod-based Pinecone index.',
  audience: 'human',
  aiMetadata: { description: 'Creates a new Pinecone vector index in the connected project, supporting both serverless (cloud + region) and pod-based (environment + pod type) deployments selected via the index type. Use to provision a fresh index before storing or querying vectors; not for adding data to an existing one. Requires a unique name and, for dense indexes, a positive dimension. Not idempotent: re-running creates or conflicts with an index, though enabling Suppress Conflicts lets a repeat call against an existing index avoid erroring.', idempotent: false },
  propertyGroups: [
    {
      key: 'index',
      display: 'section',
      label: 'Index',
      icon: 'type',
      props: ['name', 'dimension', 'vectorType', 'metric']
    },
    {
      key: 'deployment',
      display: 'section',
      label: 'Deployment',
      icon: 'sliders',
      props: [
        'indexType',
        'deployment_info',
        'cloud',
        'region',
        'environment',
        'podType',
        'replicas',
        'shards',
        'pods'
      ]
    }
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Index Name',
      description: 'Lowercase letters, numbers and hyphens, up to 45 characters.',
      placeholder: 'my-index',
      required: true,
      width: 'half'
    }),
    dimension: Property.Number({
      displayName: 'Vector Dimension',
      description: 'Length of each vector. Required for dense, empty for sparse.',
      required: false,
      width: 'half'
    }),
    vectorType: Property.StaticDropdown<'dense' | 'sparse'>({
      displayName: 'Vector Type',
      description: 'Dense suits most uses; sparse is for keyword search.',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Dense', value: 'dense' },
          { label: 'Sparse', value: 'sparse' }
        ]
      },
      defaultValue: 'dense'
    }),
    metric: Property.StaticDropdown<'cosine' | 'euclidean' | 'dotproduct'>({
      displayName: 'Metric',
      description:
        'Similarity measure. Empty: cosine (dense) or dot product (sparse).',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Cosine', value: 'cosine' },
          { label: 'Euclidean', value: 'euclidean' },
          { label: 'Dot Product', value: 'dotproduct' }
        ]
      }
    }),
    indexType: Property.StaticDropdown({
      displayName: 'Index Type',
      display: 'cards',
      description: 'Serverless scales on its own; pod-based runs on fixed pods.',
      required: true,
      options: {
        options: [
          {
            label: 'Serverless',
            value: 'serverless',
            description: 'Cloud + region',
            icon: 'location'
          },
          {
            label: 'Pod-based',
            value: 'pod',
            description: 'Fixed pods',
            icon: 'sliders'
          }
        ]
      },
      defaultValue: 'serverless'
    }),
    deployment_info: Property.MarkDown({
      value:
        'Serverless uses Cloud Provider and Region. Pod-based uses Environment and the pod fields below.',
      variant: MarkdownVariant.INFO
    }),
    cloud: Property.StaticDropdown<'aws' | 'gcp' | 'azure'>({
      displayName: 'Cloud Provider',
      description: 'Cloud that runs a serverless index; needed for Serverless.',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'AWS', value: 'aws' },
          { label: 'GCP', value: 'gcp' },
          { label: 'Azure', value: 'azure' }
        ]
      },
      defaultValue: 'aws'
    }),
    region: Property.ShortText({
      displayName: 'Region',
      description: 'Region on that cloud, e.g. us-east-1; needed for Serverless.',
      required: false,
      width: 'half',
      defaultValue: 'us-west-2'
    }),
    environment: Property.ShortText({
      displayName: 'Environment',
      description: 'Where a pod-based index runs; needed for Pod-based.',
      placeholder: 'us-east1-gcp',
      required: false,
      width: 'half'
    }),
    podType: Property.StaticDropdown({
      displayName: 'Pod Type',
      description:
        'Pod family (s1, p1, p2) and size (x1 to x8); needed for Pod-based.',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 's1.x1', value: 's1.x1' },
          { label: 's1.x2', value: 's1.x2' },
          { label: 's1.x4', value: 's1.x4' },
          { label: 's1.x8', value: 's1.x8' },
          { label: 'p1.x1', value: 'p1.x1' },
          { label: 'p1.x2', value: 'p1.x2' },
          { label: 'p1.x4', value: 'p1.x4' },
          { label: 'p1.x8', value: 'p1.x8' },
          { label: 'p2.x1', value: 'p2.x1' },
          { label: 'p2.x2', value: 'p2.x2' },
          { label: 'p2.x4', value: 'p2.x4' },
          { label: 'p2.x8', value: 'p2.x8' }
        ]
      },
      defaultValue: 'p1.x1'
    }),
    replicas: Property.Number({
      displayName: 'Replicas',
      description: 'Copies of the index, for availability.',
      required: false,
      width: 'half'
    }),
    shards: Property.Number({
      displayName: 'Shards',
      description: 'Parts the data is split across.',
      required: false,
      width: 'half'
    }),
    pods: Property.Number({
      displayName: 'Pods',
      description: 'Total pods; should equal shards × replicas.',
      required: false
    }),
    deletionProtection: Property.Checkbox({
      displayName: 'Deletion Protection',
      description: 'Block deleting the index until this is turned off.',
      required: false,
      advanced: true,
      defaultValue: false
    }),
    waitUntilReady: Property.Checkbox({
      displayName: 'Wait Until Ready',
      description: 'Finish the step only once the index can take data.',
      required: false,
      advanced: true,
      defaultValue: false
    }),
    suppressConflicts: Property.Checkbox({
      displayName: 'Ignore Existing Index',
      description: "Don't fail if an index with this name already exists.",
      required: false,
      advanced: true,
      defaultValue: false
    }),
    tags: Property.Json({
      displayName: 'Tags',
      description: 'Labels as JSON, e.g. {"team": "search"}.',
      required: false,
      advanced: true
    }),
    sourceCollection: Property.ShortText({
      displayName: 'Source Collection',
      description: 'Collection to create the index from.',
      required: false,
      advanced: true
    })
  },
  async run(context) {
    const {
      name,
      dimension,
      indexType,
      cloud,
      region,
      environment,
      podType,
      replicas,
      shards,
      pods,
      metric,
      vectorType,
      deletionProtection,
      waitUntilReady,
      suppressConflicts,
      tags,
      sourceCollection
    } = context.propsValue;

    if (!name) {
      throw new Error(
        'You must pass a non-empty string for `name` in order to create an index.'
      );
    }

    if (dimension && dimension <= 0) {
      throw new Error(
        'You must pass a positive integer for `dimension` in order to create an index.'
      );
    }

    const vType = vectorType?.toLowerCase() || 'dense';
    if (vType === 'sparse') {
      if (dimension && dimension > 0) {
        throw new Error('Sparse indexes cannot have a `dimension`.');
      }
      if (metric && metric !== 'dotproduct') {
        throw new Error('Sparse indexes must have a `metric` of `dotproduct`.');
      }
    } else if (vType === 'dense') {
      if (!dimension || dimension <= 0) {
        throw new Error(
          'You must pass a positive `dimension` when creating a dense index.'
        );
      }
    }

    try {
      let spec: PineconeLegacyIndexSpec | undefined;

      if (indexType === 'serverless') {
        if (!cloud) {
          throw new Error(
            'You must pass a `cloud` for the serverless `spec` object in order to create an index.'
          );
        }
        if (!region) {
          throw new Error(
            'You must pass a `region` for the serverless `spec` object in order to create an index.'
          );
        }

        spec = {
          serverless: {
            cloud: cloud,
            region: region,
            ...(sourceCollection && { sourceCollection })
          }
        };
      } else if (indexType === 'pod') {
        if (!environment) {
          throw new Error(
            'You must pass an `environment` for the pod `spec` object in order to create an index.'
          );
        }
        if (!podType) {
          throw new Error(
            'You must pass a `podType` for the pod `spec` object in order to create an index.'
          );
        }

        spec = {
          pod: {
            environment: environment,
            podType: podType,
            ...(replicas && { replicas }),
            ...(shards && { shards }),
            ...(pods && { pods }),
            ...(sourceCollection && { sourceCollection })
          }
        };
      }

      if (!spec) {
        throw new Error(
          'You must pass a `pods` or `serverless` `spec` object in order to create an index.'
        );
      }

      const resolvedMetric = metric || (vType === 'sparse' ? 'dotproduct' : 'cosine');

      const createIndexRequest: PineconeLegacyCreateIndexRequest = {
        name: name,
        dimension: dimension,
        spec: spec,
        metric: resolvedMetric,
        ...(vectorType && { vectorType }),
        ...(deletionProtection !== undefined && {
          deletionProtection: deletionProtection ? 'enabled' : 'disabled'
        }),
        ...(tags && {
          tags: Object.fromEntries(
            Object.entries(tags).map(([key, value]) => [key, String(value)])
          )
        })
      };

      const response = await pineconeApi.createLegacyIndex({
        auth: context.auth,
        request: createIndexRequest,
        waitUntilReady: waitUntilReady || false,
        suppressConflicts: suppressConflicts || false
      });

      return {
        success: true,
        indexName: name,
        dimension: dimension,
        indexType: indexType,
        spec: spec,
        metric: resolvedMetric,
        vectorType: vType,
        ...(tags && { tags }),
        message: 'Index created successfully',
        ...(response && { response })
      };
    } catch (caught) {
      return caught;
    }
  }
});
