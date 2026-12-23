import { DropdownState, Property } from '@activepieces/pieces-framework';

import { raindropAuth } from '../auth';
import { raindropApi } from './api';
import type { RaindropCollection } from './types';

function collectionId<R extends boolean>({
  required,
  displayName = 'Collection',
  description = 'Empty: saved to Unsorted.',
}: PropParams<R>) {
  return Property.Dropdown({
    displayName,
    description,
    refreshers: [],
    required,
    auth: raindropAuth,
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Please connect your account first',
        });
      }
      try {
        const [rootCollections, childCollections] = await Promise.all([
          raindropApi.listCollections({ auth }),
          raindropApi.listChildCollections({ auth }),
        ]);
        const allCollections = [...rootCollections, ...childCollections];
        const titlesById = new Map(
          allCollections.map((c) => [c._id, c.title])
        );
        return {
          disabled: false,
          options: [
            { label: 'Unsorted', value: -1 },
            ...allCollections.map((c) => ({
              label: collectionLabel({ collection: c, titlesById }),
              value: c._id,
            })),
          ],
        };
      } catch {
        return disabledOptions({
          placeholder: 'Failed to load collections. Check your connection.',
        });
      }
    },
  });
}

function bookmarkId() {
  return Property.ShortText({
    displayName: 'Bookmark ID',
    description:
      'The number after /item/ when the bookmark is open in Raindrop.io.',
    placeholder: '123456789',
    required: true,
  });
}

function collectionLabel({
  collection,
  titlesById,
}: {
  collection: RaindropCollection;
  titlesById: Map<number, string>;
}): string {
  const parentTitle = collection.parent
    ? titlesById.get(collection.parent.$id)
    : undefined;
  return parentTitle
    ? `${collection.title} (in ${parentTitle})`
    : collection.title;
}

function disabledOptions({ placeholder }: { placeholder: string }): DropdownState<never> {
  return { disabled: true, options: [], placeholder };
}

export const raindropProps = { collectionId, bookmarkId };

export type PropParams<R extends boolean> = {
  required: R;
  displayName?: string;
  description?: string;
};
