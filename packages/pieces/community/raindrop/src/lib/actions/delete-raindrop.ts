import { HttpMethod } from '@activepieces/pieces-common';
import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { raindropAuth } from '../auth';
import { raindropClient } from '../common/client';
import { raindropProps } from '../common/props';
import { deleteRaindropOutputSchema } from '../output-schemas';

export const deleteRaindropAction = createAction({
  auth: raindropAuth,
  name: 'delete_raindrop',
  outputSchema: deleteRaindropOutputSchema,
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Bookmark',
  description:
    'Moves a bookmark to the trash, or deletes it permanently if it is already there.',
  audience: 'human',
  aiMetadata: {
    description:
      'Moves a Raindrop.io bookmark, identified by its numeric ID, to the trash, or deletes it permanently if it is already there. Use to remove a bookmark from a user\'s active collections. Not idempotent: do not repeat the call, because a second one on the same ID deletes the bookmark for good.',
    idempotent: false,
  },
  props: {
    trash_warning: Property.MarkDown({
      value: 'A bookmark that is already in the trash is deleted permanently.',
      variant: MarkdownVariant.WARNING,
    }),
    raindrop_id: raindropProps.bookmarkId(),
  },
  async run(context) {
    const { raindrop_id } = context.propsValue;

    await raindropClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.DELETE,
      path: `/raindrop/${raindrop_id}`,
    });

    return { success: true, deleted_id: raindrop_id };
  },
});
