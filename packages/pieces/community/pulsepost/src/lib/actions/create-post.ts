import { createAction, Property } from '@activepieces/pieces-framework';
import { pulsepostAuth } from '../common/auth';
import { pulsepostApi } from '../common/client';
import { pulsepostProps } from '../common/props';

export const createPost = createAction({
  auth: pulsepostAuth,
  name: 'create_post',
  classification: 'WRITE',
  displayName: 'Create Post',
  description:
    'Save a draft, schedule a post or publish now on one or more channels',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a PulsePost post on one or more connected channels as a draft, scheduled for a date, or published right away. A date is required when scheduling. Media URLs are imported before the post is created. Not idempotent: each call creates new posts.',
    idempotent: false,
  },
  props: {
    channels: pulsepostProps.channels,
    content: Property.LongText({
      displayName: 'Content',
      description: 'The text of the post.',
      required: true,
    }),
    type: Property.StaticDropdown({
      displayName: 'Post Type',
      description:
        'Draft keeps the post in your PulsePost calendar for review.',
      required: true,
      defaultValue: 'draft',
      options: {
        options: [
          { label: 'Draft', value: 'draft' },
          { label: 'Schedule', value: 'schedule' },
          { label: 'Publish now', value: 'now' },
        ],
      },
    }),
    date: Property.DateTime({
      displayName: 'Date',
      description:
        'When to publish. Required for Schedule; defaults to now otherwise.',
      required: false,
    }),
    mediaUrls: Property.Array({
      displayName: 'Media URLs',
      description: 'Public image or video URLs to attach.',
      required: false,
    }),
    comments: Property.Array({
      displayName: 'Thread Replies',
      description: 'Optional follow-up posts or first comments, in order.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Optional PulsePost tags.',
      required: false,
    }),
    settings: Property.Json({
      displayName: 'Provider Settings',
      description: 'Optional network-specific settings as a JSON object.',
      required: false,
    }),
    shortLink: Property.Checkbox({
      displayName: 'Shorten Links',
      description: 'Shorten URLs in the post content.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const {
      channels,
      content,
      type,
      date,
      mediaUrls,
      comments,
      tags,
      settings,
      shortLink,
    } = context.propsValue;
    if (!isPostType(type)) {
      throw new Error('Post Type must be Draft, Schedule or Publish now.');
    }
    if (type === 'schedule' && !date) {
      throw new Error('Choose a Date to schedule the post.');
    }
    if (!content.trim()) {
      throw new Error('Content cannot be empty.');
    }
    const publishDate = date
      ? new Date(date).toISOString()
      : new Date().toISOString();
    const results = await pulsepostApi.createPost({
      connection: {
        apiKey: context.auth.props.api_key,
        baseUrl: context.auth.props.base_url,
      },
      post: {
        channelIds: channels.map(String),
        content,
        type,
        date: publishDate,
        mediaUrls: toStringList(mediaUrls),
        comments: toStringList(comments),
        tags: toStringList(tags),
        settings: settings ?? {},
        shortLink: shortLink ?? false,
      },
    });
    const ids = results
      .map((r) => r['postId'] ?? r['id'])
      .filter((id): id is string => typeof id === 'string');
    return {
      id: ids[0] ?? null,
      post_ids: ids,
      post_type: type,
      publish_date: publishDate,
      channel_ids: channels,
      results,
    };
  },
});

function isPostType(value: string): value is 'draft' | 'schedule' | 'now' {
  return value === 'draft' || value === 'schedule' || value === 'now';
}

function toStringList(value: unknown[] | undefined): string[] {
  return (value ?? []).map((v) => String(v).trim()).filter((v) => v.length > 0);
}
