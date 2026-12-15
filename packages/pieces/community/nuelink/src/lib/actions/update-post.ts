import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { nuelinkAuths } from '../auth';
import { nuelinkClient } from '../common/client';
import { nuelinkPosts } from '../common/operations';
import { nuelinkProps } from '../common/props';
import { nuelinkOutputSchemas } from '../output-schemas';

export const updatePost = createAction({
  name: 'update_post',
  classification: 'WRITE',
  auth: nuelinkAuths,
  displayName: 'Update Post',
  description: 'Changes the caption of a post that is not published yet, turns it back into a draft, reschedules it or moves it in the queue.',
  audience: 'human',
  aiMetadata: {
    description:
      'Edits a post that has not been published yet: change its caption, turn it back into a draft, reschedule it, re-queue it, or move it to the front or back of its queue. Published posts (409) and polls cannot be edited. To stop a post from going out, set publishMode DRAFT rather than deleting it. Setting the same values again changes nothing.',
    idempotent: true,
  },
  props: {
    brand: nuelinkProps.brand(),
    postId: Property.ShortText({
      displayName: 'Post ID',
      description: 'From Create Post in Collection or List Posts.',
      placeholder: '12345',
      required: true,
    }),
    changesInfo: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    caption: Property.LongText({
      displayName: 'New Caption',
      description: 'Replaces the post text (up to 3,000 characters). Media is kept.',
      required: false,
    }),
    publishMode: Property.StaticDropdown({
      displayName: 'New Publish Mode',
      required: false,
      options: {
        options: [
          { label: 'Draft (stop it from publishing)', value: 'DRAFT' },
          { label: 'Queue', value: 'QUEUE' },
          { label: 'Schedule', value: 'SCHEDULE' },
        ],
      },
    }),
    scheduledAt: Property.DateTime({
      displayName: 'Scheduled Time',
      description: 'Only with Schedule, at least 10 min ahead. Include a timezone offset.',
      required: false,
      width: 'half',
    }),
    queuePosition: Property.StaticDropdown({
      displayName: 'Queue Position',
      description: 'Front publishes next. Use it alone or with Queue.',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Front', value: 'FRONT' },
          { label: 'Back', value: 'BACK' },
        ],
      },
    }),
  },
  propertyGroups: [
    { key: 'post', display: 'section', label: 'Post to update', icon: 'send', props: ['brand', 'postId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['changesInfo', 'caption', 'publishMode', 'scheduledAt', 'queuePosition'] },
  ],
  outputSchema: nuelinkOutputSchemas.updatePost,
  async run(context) {
    const apiKey = nuelinkClient.apiKeyOf({ auth: context.auth });
    const brandId = nuelinkClient.numericId({ value: context.propsValue.brand, label: 'Brand' });
    const postId = nuelinkClient.numericId({ value: context.propsValue.postId, label: 'Post ID' });
    return nuelinkPosts.update({ apiKey, brandId, postId, props: context.propsValue });
  },
});
