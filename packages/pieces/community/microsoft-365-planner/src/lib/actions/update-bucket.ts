import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { microsoft365PlannerAuth } from '../auth';
import { microsoft365PlannerApi } from '../common/api';
import { microsoft365PlannerProps } from '../common/props';
import { microsoft365PlannerSuccessOutputSchema } from '../output-schemas';

export const updateBucketAction = createAction({
  auth: microsoft365PlannerAuth,
  name: 'updateBucket',
  outputSchema: microsoft365PlannerSuccessOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Bucket',
  description: 'Rename a bucket or change its position.',
  audience: 'human',
  aiMetadata: {
    description: 'Updates an existing bucket\'s name and/or order hint, identified by bucket ID within a plan. Use to rename or reorder a bucket. Idempotent: applying the same field values repeatedly leaves the bucket in the same end state.',
    idempotent: true,
  },
  props: {
    planId: microsoft365PlannerProps.planId({ required: true }),
    id: microsoft365PlannerProps.bucketId({ required: true }),
    info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Bucket Name',
      placeholder: 'In Review',
      required: false,
    }),
    orderHint: microsoft365PlannerProps.orderHint({
      required: false,
      description: 'The Order Hint of the bucket before, a space, the Order Hint of the bucket after, then "!". Leave empty to keep the current position.',
    }),
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Bucket to Update',
      icon: 'inbox',
      props: ['planId', 'id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['info', 'name'],
    },
  ],
  async run({ auth, propsValue }) {
    const { planId: _planId, id, info: _info, ...updateParams } = propsValue;
    if (!id) {
      throw new Error('Bucket ID is required to update a bucket.');
    }
    return await microsoft365PlannerApi.updateBucket({
      auth,
      id,
      ...updateParams,
    });
  },
});
