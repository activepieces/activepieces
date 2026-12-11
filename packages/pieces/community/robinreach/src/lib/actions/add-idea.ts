import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const addIdeaAction = createAction({
  auth: robinreachAuth,
  name: 'add_idea',
  displayName: 'Add Idea',
  description: 'Add a post idea to the ideas board of a brand',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Adds one idea to the top of the ideas board of a brand, with optional notes, links and labels. An idea is not a post and is not tied to a profile or date. Each call adds a new idea, so a retry duplicates it.',
    idempotent: false,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'The brand whose ideas board gets the idea. Leave empty for the default brand of the API key.' }),
    title: Property.ShortText({ displayName: 'Title', description: 'Up to 200 characters.', required: true }),
    notes: Property.LongText({ displayName: 'Notes', required: false }),
    links: Property.Array({ displayName: 'Links', required: false }),
    labels: Property.Array({ displayName: 'Labels', required: false }),
    format: Property.StaticDropdown({
      displayName: 'Format',
      description: 'The kind of post the idea is for.',
      required: false,
      options: {
        options: ['reel', 'carousel', 'image', 'video', 'text', 'thread', 'story'].map((value) => ({
          label: `${value.charAt(0).toUpperCase()}${value.slice(1)}`,
          value,
        })),
      },
    }),
  },
  async run({ auth, propsValue }) {
    const notes = robinreachApi.text(propsValue.notes);
    const links = robinreachApi.strings(propsValue.links);
    const labels = robinreachApi.strings(propsValue.labels);
    const body = await robinreachApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/ideas',
      brandId: robinreachApi.text(propsValue.brandId),
      body: {
        ideas: [
          {
            title: propsValue.title,
            ...(notes === undefined ? {} : { notes }),
            ...(links.length > 0 ? { links } : {}),
            ...(labels.length > 0 ? { labels } : {}),
            ...(propsValue.format ? { format: propsValue.format } : {}),
          },
        ],
      },
    });
    const idea = robinreachApi.records(robinreachApi.isRecord(body) ? body['created'] : undefined)[0];
    if (idea === undefined) {
      throw new Error('RobinReach did not return the new idea.');
    }
    return {
      id: idea['id'] ?? null,
      title: idea['title'] ?? null,
      notes: idea['notes'] ?? null,
      column: idea['column'] ?? null,
      format: idea['format'] ?? null,
      links: robinreachApi.strings(idea['links']).join(', '),
      labels: robinreachApi.strings(idea['labels']).join(', '),
      created_at: idea['created_at'] ?? null,
    };
  },
});
