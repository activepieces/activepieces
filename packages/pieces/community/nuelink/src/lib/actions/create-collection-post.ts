import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { nuelinkAuths } from '../auth';
import { nuelinkClient } from '../common/client';
import { nuelinkPosts } from '../common/operations';
import { nuelinkProps } from '../common/props';
import { nuelinkOutputSchemas } from '../output-schemas';

export const createCollectionPost = createAction({
  name: 'create_collection_post',
  classification: 'WRITE',
  auth: nuelinkAuths,
  displayName: 'Create Post in Collection',
  description: 'Creates a post in a Nuelink collection as a draft, in the queue, at a scheduled time or right away. It goes to every channel in the collection.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates a post in a Nuelink collection; it goes to every channel connected to that collection. DRAFT (the default) saves without publishing, QUEUE takes the collection\'s next time slot, SCHEDULE needs scheduledAt at least 10 minutes ahead, and IMMEDIATE publishes now. Use IMMEDIATE only when the user explicitly asks to post now. Each call creates a new post, so do not retry after a timeout without checking List Posts first.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'destination', display: 'section', label: 'Post to', icon: 'send', props: ['postToInfo', 'brand', 'collection'] },
    { key: 'timing', display: 'section', label: 'When to publish', icon: 'calendar', props: ['publishMode', 'scheduledAt'] },
    { key: 'content', display: 'section', label: 'Content', icon: 'text', props: ['caption', 'title', 'media', 'alt', 'link'] },
    { key: 'first_comment', display: 'section', label: 'First comment', icon: 'reply', props: ['firstComment', 'firstCommentDelaySeconds'] },
    { key: 'networks', display: 'section', label: 'Network options', icon: 'tag', props: ['instagramShareToFeed', 'instagramCollab', 'tiktokAutoAddMusic', 'youtubeTags'] },
  ],
  props: {
    postToInfo: Property.MarkDown({
      value: 'The post goes to every channel connected to the collection.',
      variant: MarkdownVariant.INFO,
    }),
    brand: nuelinkProps.brand(),
    collection: nuelinkProps.collection({ required: true, description: 'The collection to add the post to.' }),
    publishMode: Property.StaticDropdown({
      displayName: 'Publish Mode',
      description: 'What happens to the post once it is created.',
      display: 'cards',
      required: true,
      defaultValue: 'DRAFT',
      options: {
        options: [
          { label: 'Draft', value: 'DRAFT', description: 'Save only', icon: 'file' },
          { label: 'Queue', value: 'QUEUE', description: 'Next free slot', icon: 'inbox' },
          { label: 'Schedule', value: 'SCHEDULE', description: 'At a set time', icon: 'calendar' },
          { label: 'Publish Now', value: 'IMMEDIATE', description: 'Right away', icon: 'send' },
        ],
      },
    }),
    scheduledAt: Property.DateTime({
      displayName: 'Scheduled Time',
      description: 'Only for Schedule, at least 10 min ahead. Include a timezone offset.',
      required: false,
    }),
    caption: Property.LongText({
      displayName: 'Caption',
      description: 'Up to 3,000 characters. Two empty lines between parts make a thread.',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'Used for videos, Reels and Pinterest pins (up to 255 characters).',
      required: false,
    }),
    media: Property.Array({
      displayName: 'Media',
      description: 'Up to 10 public image or video URLs, or media IDs from Upload Media.',
      required: false,
    }),
    alt: Property.ShortText({
      displayName: 'Alt Text',
      description: 'Describes the image or video for screen readers.',
      placeholder: 'A red bike on a hill',
      width: 'half',
      required: false,
    }),
    link: Property.ShortText({
      displayName: 'Link',
      description: 'For Pinterest pins and the Google Business "Learn more" button.',
      placeholder: 'https://example.com',
      width: 'half',
      required: false,
    }),
    postAsStory: Property.Checkbox({
      displayName: 'Post as Story',
      description: 'Publish as a story on channels that support stories.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
    autoThreadText: Property.Checkbox({
      displayName: 'Split Long Text into a Thread',
      description: 'Let Nuelink split text that is too long for a channel into a thread.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
    firstComment: Property.LongText({
      displayName: 'First Comment',
      description: 'Posted under the post once it is live (up to 1,000 characters).',
      required: false,
    }),
    firstCommentDelaySeconds: Property.Number({
      displayName: 'First Comment Delay',
      description: 'Seconds after publishing. Needed when First Comment is set.',
      required: false,
    }),
    instagramShareToFeed: Property.Checkbox({
      displayName: 'Instagram: Share Reel to Feed',
      description: 'Reels also show in the feed. Off: Nuelink\'s default.',
      required: false,
      defaultValue: false,
    }),
    instagramCollab: Property.ShortText({
      displayName: 'Instagram: Collaborator',
      description: 'Instagram username to invite as a collaborator.',
      placeholder: 'username',
      required: false,
    }),
    tiktokAutoAddMusic: Property.Checkbox({
      displayName: 'TikTok: Add Music Automatically',
      description: 'Adds music to photo posts. Off: Nuelink\'s default.',
      required: false,
      defaultValue: false,
    }),
    youtubeTags: Property.Array({
      displayName: 'YouTube: Tags',
      description: 'Tags for YouTube videos.',
      required: false,
    }),
  },
  outputSchema: nuelinkOutputSchemas.createCollectionPost,
  async run(context) {
    const apiKey = nuelinkClient.apiKeyOf({ auth: context.auth });
    const brandId = nuelinkClient.numericId({ value: context.propsValue.brand, label: 'Brand' });
    const collectionId = nuelinkClient.numericId({ value: context.propsValue.collection, label: 'Collection' });
    return nuelinkPosts.create({ apiKey, brandId, collectionId, props: context.propsValue, pollAllowed: false });
  },
});
