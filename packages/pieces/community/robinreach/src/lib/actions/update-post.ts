import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const updatePostAction = createAction({
  auth: robinreachAuth,
  name: 'update_post',
  displayName: 'Update Post',
  description: 'Change the text, time, status, media or labels of a draft or scheduled post',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Changes only the fields given on a draft or scheduled post; published posts cannot be edited. New media is added to the media the post has. Labels are added unless Replace Labels is on. Setting the status to scheduled needs a future publish time.',
    idempotent: true,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'Narrows the Post list to one brand. Leave empty to list the posts of every brand.' }),
    postId: robinreachProps.post({ description: 'The draft or scheduled post to change.' }),
    content: Property.LongText({ displayName: 'Text', description: 'Leave empty to keep the text.', required: false }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Leave empty to keep the status.',
      required: false,
      options: {
        options: [
          { label: 'Draft', value: 'draft' },
          { label: 'Scheduled', value: 'scheduled' },
        ],
      },
    }),
    publishTime: Property.DateTime({
      displayName: 'Publish Time',
      description: 'Leave empty to keep the time.',
      required: false,
    }),
    mediaUrls: Property.Array({
      displayName: 'Media URLs To Add',
      description: 'Added to the media the post already has.',
      required: false,
    }),
    labels: Property.Array({ displayName: 'Labels', description: 'Added to the labels of the post.', required: false }),
    replaceLabels: Property.Checkbox({
      displayName: 'Replace Labels',
      description: 'Remove the labels the post has and keep only the ones above.',
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const postId = robinreachApi.text(propsValue.postId);
    if (postId === undefined) {
      throw new Error('Post is required.');
    }
    const content = robinreachApi.text(propsValue.content);
    const publishTime = robinreachApi.text(propsValue.publishTime);
    const mediaUrls = robinreachApi.strings(propsValue.mediaUrls);
    const labels = robinreachApi.strings(propsValue.labels);
    const changes = {
      ...(content === undefined ? {} : { content }),
      ...(propsValue.status ? { status: propsValue.status } : {}),
      ...(publishTime === undefined ? {} : { publish_time: publishTime }),
      ...(mediaUrls.length > 0 ? { media_urls: mediaUrls } : {}),
      ...(labels.length > 0 ? { labels, replace_labels: propsValue.replaceLabels === true } : {}),
    };
    if (Object.keys(changes).length === 0) {
      throw new Error('Nothing to change. Fill in at least one field.');
    }
    return robinreachApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.PATCH,
      path: `/posts/${postId}`,
      brandId: robinreachApi.text(propsValue.brandId),
      body: changes,
    });
  },
});
