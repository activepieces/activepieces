import { HttpMethod } from '@activepieces/pieces-common';
import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { raindropAuth } from '../auth';
import { raindropClient } from '../common/client';
import { raindropProps } from '../common/props';
import type { RaindropItem } from '../common/types';
import { raindropUtils } from '../common/utils';
import { updateRaindropOutputSchema } from '../output-schemas';

export const updateRaindropAction = createAction({
  auth: raindropAuth,
  name: 'update_raindrop',
  outputSchema: updateRaindropOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Bookmark',
  description: 'Updates the details of an existing bookmark',
  audience: 'human',
  aiMetadata: {
    description:
      'Updates an existing Raindrop.io bookmark identified by its numeric ID, changing any of title, excerpt, note, tags, collection, or favorite flag. Empty text, tags or collection leave the current value; supplying tags replaces the existing tag list. The favorite flag is always applied: leaving it off removes the bookmark from favorites. Idempotent: repeating the same update yields the same final state.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'bookmark',
      display: 'section',
      label: 'Bookmark to Update',
      icon: 'file',
      props: ['raindrop_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: [
        'changes_info',
        'title',
        'excerpt',
        'note',
        'collection_id',
        'tags',
        'important',
      ],
    },
  ],
  props: {
    raindrop_id: raindropProps.bookmarkId(),
    changes_info: Property.MarkDown({
      value:
        'Empty fields keep their current value. Favorite is always applied: leaving it off removes the bookmark from your favorites.',
      variant: MarkdownVariant.WARNING,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      required: false,
    }),
    excerpt: Property.LongText({
      displayName: 'Excerpt',
      required: false,
    }),
    note: Property.LongText({
      displayName: 'Note',
      required: false,
    }),
    collection_id: raindropProps.collectionId({
      required: false,
      description: 'Moves the bookmark to this collection.',
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'One tag per row. These replace all current tags.',
      required: false,
    }),
    important: Property.Checkbox({
      displayName: 'Favorite',
      description: 'Off removes the bookmark from your favorites.',
      required: false,
    }),
  },
  async run(context) {
    const { raindrop_id, title, excerpt, note, collection_id, tags, important } =
      context.propsValue;

    const body: Record<string, unknown> = {};
    if (title !== undefined && title !== null) body['title'] = title;
    if (excerpt !== undefined && excerpt !== null) body['excerpt'] = excerpt;
    if (note !== undefined && note !== null) body['note'] = note;
    if (collection_id !== null && collection_id !== undefined) {
      body['collection'] = { $id: collection_id };
    }
    const filledTags = raindropUtils.dropBlankTags({ tags });
    if (filledTags.length > 0) body['tags'] = filledTags;
    if (important !== undefined && important !== null) body['important'] = important;

    const response = await raindropClient.request<{ item: RaindropItem }>({
      auth: context.auth,
      method: HttpMethod.PUT,
      path: `/raindrop/${raindrop_id}`,
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    return raindropUtils.flattenRaindrop({ raindrop: response.item });
  },
});
