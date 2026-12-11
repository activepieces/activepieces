import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const createPostAction = createAction({
  auth: robinreachAuth,
  name: 'create_post',
  displayName: 'Create Post',
  description: 'Draft, schedule or publish a post to one or more social profiles',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates one post for social profiles of one brand, saved as a draft, scheduled for a time, published at once, or sent for approval. Instagram, TikTok, Pinterest and YouTube need media; YouTube and WordPress need a title in Platform Options. Each call creates a new post, so a retry duplicates it.',
    idempotent: false,
  },
  props: {
    brandId: robinreachProps.requiredBrand({ description: 'The brand the post belongs to.' }),
    profileIds: robinreachProps.profiles(),
    content: Property.LongText({
      displayName: 'Text',
      description: 'The text of the post.',
      required: true,
    }),
    mode: Property.StaticDropdown({
      displayName: 'What To Do',
      description: 'Publish now sends the post to the social networks as soon as the step runs.',
      required: true,
      defaultValue: 'draft',
      options: {
        options: [
          { label: 'Save as draft', value: 'draft' },
          { label: 'Schedule for Publish Time', value: 'scheduled' },
          { label: 'Publish now', value: 'now' },
          { label: 'Send for approval', value: 'pending_approval' },
        ],
      },
    }),
    publishTime: Property.DateTime({
      displayName: 'Publish Time',
      description: 'When the post goes out. Needed to schedule a post or send it for approval.',
      required: false,
    }),
    mediaUrls: Property.Array({
      displayName: 'Media URLs',
      description: 'Links to the images, videos or PDF of the post. Use the URL of an Upload Media step.',
      required: false,
    }),
    labels: Property.Array({
      displayName: 'Labels',
      description: 'Labels to file the post under. New ones are created.',
      required: false,
    }),
    timezone: Property.ShortText({
      displayName: 'Timezone',
      description: 'For example America/Los_Angeles. A Publish Time without an offset is read in this timezone.',
      advanced: true,
      required: false,
    }),
    platformOptions: Property.Json({
      displayName: 'Platform Options',
      description:
        'Settings for single networks, keyed by platform, for example {"youtube": {"title": "My video"}, "pinterest": {"board_id": "123"}}. See the RobinReach API docs for every option.',
      advanced: true,
      required: false,
    }),
    ideaId: Property.Number({
      displayName: 'Idea ID',
      description: 'Links the post to an idea on the ideas board, so the idea moves along with the post.',
      advanced: true,
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const brandId = robinreachApi.text(propsValue.brandId);
    const mode = propsValue.mode;
    const publishTime = robinreachApi.text(propsValue.publishTime);
    const profileIds = robinreachApi.strings(propsValue.profileIds);
    if (profileIds.length === 0) {
      throw new Error('Choose at least one social profile to post to.');
    }
    if ((mode === 'scheduled' || mode === 'pending_approval') && publishTime === undefined) {
      throw new Error('Publish Time is required to schedule a post or send it for approval.');
    }
    const mediaUrls = robinreachApi.strings(propsValue.mediaUrls);
    const labels = robinreachApi.strings(propsValue.labels);
    const timezone = robinreachApi.text(propsValue.timezone);
    const created = await robinreachApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/posts',
      brandId,
      body: {
        content: propsValue.content,
        social_profile_ids: profileIds.map(robinreachApi.profileId),
        status: mode === 'now' ? 'draft' : mode,
        publish_time: publishTime ?? new Date().toISOString(),
        ...(mediaUrls.length > 0 ? { media_urls: mediaUrls } : {}),
        ...(labels.length > 0 ? { labels } : {}),
        ...(timezone === undefined ? {} : { timezone }),
        ...(robinreachApi.isRecord(propsValue.platformOptions) ? { platform_options: propsValue.platformOptions } : {}),
        ...(typeof propsValue.ideaId === 'number' ? { idea_id: propsValue.ideaId } : {}),
      },
    });
    const post = robinreachApi.isRecord(created) ? created : {};
    const postId = robinreachApi.text(post['post_id']);
    if (postId === undefined) {
      throw new Error('RobinReach did not return the ID of the new post.');
    }
    const result = {
      post_id: post['post_id'],
      post_status: post['post_status'] ?? null,
      message: post['message'] ?? null,
      idea_warning: post['idea_warning'] ?? null,
      published_now: false,
    };
    if (mode !== 'now') {
      return result;
    }
    const published = await robinreachApi
      .call({ apiKey, method: HttpMethod.POST, path: `/posts/${postId}/publish_now`, brandId })
      .catch((error: unknown) => {
        throw new Error(
          `The post was saved as draft ${postId} but not published. ${error instanceof Error ? error.message : ''}`.trim()
        );
      });
    return {
      ...result,
      post_status: 'publishing',
      message: robinreachApi.isRecord(published) ? (published['message'] ?? null) : null,
      published_now: true,
    };
  },
});
