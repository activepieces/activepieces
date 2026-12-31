import { createAction, Property } from '@activepieces/pieces-framework';
import { postizAuth } from '../common/auth';
import { aiCreatedPostOutputSchema, aiPostProps, createAiPost, parseDate } from '../common/post-body';

export const aiCreateDraftPost = createAction({
  auth: postizAuth,
  name: 'ai_create_draft_post',
  classification: 'WRITE',
  displayName: 'Create Draft Post',
  description: 'Saves a post as a draft on one channel without publishing it.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Saves a post as a draft on one connected Postiz channel; nothing is published. Use when content should be reviewed before it goes out. Needs a channel ID from List Channels; media must be IDs or paths from Upload File from URL or List Media; settings follow Get Channel Settings and the platform type is filled in automatically. Set the publish date to the time the post should go out: Change Post Status schedules the draft at that stored date and cannot change it. A draft without a date gets the current time, so scheduling it later publishes it immediately. Not idempotent: each call creates a new draft.',
    idempotent: false,
  },
  outputSchema: aiCreatedPostOutputSchema,
  props: {
    ...aiPostProps(),
    publish_date: Property.ShortText({
      displayName: 'Publish Date',
      description: 'When the post should go out once scheduled, ISO 8601, for example 2027-01-31T09:00:00Z. UTC when no offset is given.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    return createAiPost({
      auth,
      type: 'draft',
      date: parseDate({ value: propsValue.publish_date, label: 'Publish Date' }) ?? new Date().toISOString(),
      propsValue,
    });
  },
});
