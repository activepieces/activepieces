import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { clickupAuth } from '../auth';
import { listTags } from './index';

function tagsProperty({ description }: { description: string }) {
  return Property.MultiSelectDropdown({
    auth: clickupAuth,
    displayName: 'Tags',
    description,
    refreshers: ['space_id', 'workspace_id'],
    required: false,
    options: async ({ auth, workspace_id, space_id }) => {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your account first',
          options: [],
        };
      }
      const spaceIds = toSpaceIds(space_id);
      if (!workspace_id || spaceIds.length === 0) {
        return {
          disabled: true,
          placeholder: 'Select a space first',
          options: [],
        };
      }
      const accessToken = getAccessTokenOrThrow(auth);
      const responses = await Promise.all(
        spaceIds.map((spaceId) => listTags(accessToken, spaceId))
      );
      const tagNames = [
        ...new Set(
          responses.flatMap(({ tags }) => tags.map(({ name }) => name))
        ),
      ];
      return {
        disabled: false,
        options: tagNames.map((tagName) => ({
          label: tagName,
          value: encodeURIComponent(tagName),
        })),
      };
    },
  });
}

function toSpaceIds(spaceId: unknown): string[] {
  const candidates: unknown[] = Array.isArray(spaceId) ? spaceId : [spaceId];
  return candidates.filter(
    (candidate): candidate is string =>
      typeof candidate === 'string' && candidate !== ''
  );
}

export const clickupTaskTags = { property: tagsProperty };
