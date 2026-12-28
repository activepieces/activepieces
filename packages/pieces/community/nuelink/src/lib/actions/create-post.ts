import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { nuelinkAuths } from '../auth';
import { nuelinkClient } from '../common/client';

export const createPost = createAction({
  name: 'createPost',
  classification: 'WRITE',
  auth: nuelinkAuths,
  displayName: 'Create Post',
  description: 'Adds a post to the collection linked to your Nuelink automation token. Needs an Automation Token connection; with an API key, use Create Post in Collection.',
  audience: 'human',
  aiMetadata: {
    description:
      'Adds a post to the single Nuelink collection tied to this connection\'s automation token; the post then follows that collection\'s channels and schedule. It cannot choose the collection, publish mode or time, and needs an Automation Token connection; prefer Create Post in Collection. Each call creates a new post, so retries duplicate it.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'post', display: 'section', label: 'Post', icon: 'text', props: ['tokenInfo', 'body', 'media', 'title', 'altText'] },
    { key: 'video', display: 'section', label: 'Video options', icon: 'sliders', props: ['shareToFeed', 'postAsShort'] },
  ],
  props: {
    tokenInfo: Property.MarkDown({
      value: 'Needs an Automation Token connection. With an API key, use Create Post in Collection.',
      variant: MarkdownVariant.INFO,
    }),
    body: Property.LongText({
      displayName: 'Caption',
      required: true,
      description: 'Goes to the collection your automation token was made for.',
    }),
    media: Property.LongText({
      displayName: 'Media',
      required: false,
      description: 'Public URL of one image or video; it must open without a login.',
      placeholder: 'https://example.com/photo.jpg',
    }),
    title: Property.LongText({
      displayName: 'Title',
      required: false,
      description: 'Used for Reels, videos and Pinterest pins.',
    }),
    altText: Property.LongText({
      displayName: 'Alt Text',
      required: false,
      description: 'Describes the image or video for screen readers.',
    }),
    shareToFeed: Property.Checkbox({
      displayName: 'Instagram: Share Reel to Feed',
      required: false,
      description: 'Instagram Reels also appear in the feed.',
      defaultValue: false,
    }),
    postAsShort: Property.Checkbox({
      displayName: 'Treat Videos as Short-Form',
      required: false,
      description: 'Handle videos as Reels, Shorts or TikToks.',
      defaultValue: false,
    }),
  },
  async run(context) {
    const token = nuelinkClient.legacyTokenOf({ auth: context.auth });
    const { body, media, title, altText, shareToFeed, postAsShort } = context.propsValue;
    const mediaUrl = typeof media === 'string' && media.trim().length > 0 ? media.trim() : undefined;
    return nuelinkClient.legacyCreatePost({
      token,
      body: { body, media: mediaUrl, title, altText, shareToFeed, postAsShort },
    });
  },
});
