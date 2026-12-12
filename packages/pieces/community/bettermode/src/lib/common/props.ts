import { Property } from '@activepieces/pieces-framework';
import { bettermodeAuth } from '../auth';
import { BettermodeCredentials, getSession } from './client';
import { bettermodeOps } from './operations';

export const memberSpacesDropdown = Property.Dropdown({
  auth: bettermodeAuth,
  displayName: 'Space',
  description: 'Lists the spaces the connected member has joined.',
  required: true,
  refreshers: [],
  options: async ({ auth }) =>
    spaceOptions({ credentials: auth?.props, joinedOnly: true, emptyText: 'No spaces found. Join a space first.' }),
});

export const allSpacesDropdown = Property.Dropdown({
  auth: bettermodeAuth,
  displayName: 'Space',
  description: 'Lists every space the connected member can see.',
  required: true,
  refreshers: [],
  options: async ({ auth }) => spaceOptions({ credentials: auth?.props, joinedOnly: false, emptyText: 'No spaces found.' }),
});

export const invitedSpacesDropdown = Property.MultiSelectDropdown({
  auth: bettermodeAuth,
  displayName: 'Spaces',
  description: 'Spaces the person joins when they accept. Leave empty for the community defaults.',
  required: false,
  refreshers: [],
  options: async ({ auth }) => spaceOptions({ credentials: auth?.props, joinedOnly: false, emptyText: 'No spaces found.' }),
});

export const spacePostTypesDropdown = Property.Dropdown({
  auth: bettermodeAuth,
  displayName: 'Post Type',
  description: 'The kind of post to create. Lists the post types the space allows.',
  required: true,
  refreshers: ['spaceId'],
  options: async ({ auth, spaceId }) => {
    if (!auth) {
      return { options: [], disabled: true, placeholder: 'Please connect your account first' };
    }
    if (typeof spaceId !== 'string' || spaceId.length === 0) {
      return { options: [], disabled: true, placeholder: 'Please select a space first' };
    }
    try {
      const types =
        (await bettermodeOps.listSpacePostTypes({ auth: auth.props, spaceId })) ??
        (await bettermodeOps.listAllPostTypes({ auth: auth.props, context: 'post' }));
      const typeOptions = types.flatMap((type) =>
        type.id === null || type.archived === true ? [] : [{ label: type.name ?? type.id, value: type.id }]
      );
      if (typeOptions.length === 0) {
        return { options: [], disabled: false, placeholder: 'This space allows no post types.' };
      }
      return { options: typeOptions, disabled: false };
    } catch (error) {
      return {
        options: [],
        disabled: true,
        placeholder: `Could not load post types: ${error instanceof Error ? error.message : 'unknown error'}`,
      };
    }
  },
});

async function spaceOptions({
  credentials,
  joinedOnly,
  emptyText,
}: {
  credentials: BettermodeCredentials | undefined;
  joinedOnly: boolean;
  emptyText: string;
}) {
  if (credentials === undefined) {
    return { options: [], disabled: true, placeholder: 'Please connect your account first' };
  }
  try {
    const memberId = joinedOnly ? (await getSession(credentials)).memberId : undefined;
    const options: { label: string; value: string }[][] = [];
    let after: string | null = null;
    for (let pageIndex = 0; pageIndex < bettermodeOps.MAX_PAGES; pageIndex++) {
      const page = await bettermodeOps.listSpacesPage({ auth: credentials, limit: 100, after, query: undefined, memberId });
      options.push(
        page.items.flatMap((space) => (space.id === null ? [] : [{ label: space.name ?? space.id, value: space.id }]))
      );
      if (!page.has_more || page.next_cursor === null) {
        break;
      }
      after = page.next_cursor;
    }
    const flattened = options.flat();
    if (flattened.length === 0) {
      return { options: [], disabled: false, placeholder: emptyText };
    }
    return { options: flattened, disabled: false };
  } catch (error) {
    return {
      options: [],
      disabled: true,
      placeholder: `Could not load spaces: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  }
}

export const badgesDropdown = Property.Dropdown({
  auth: bettermodeAuth,
  displayName: 'Badge',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return { options: [], disabled: true, placeholder: 'Please connect your account first' };
    }
    try {
      const badges = await bettermodeOps.listBadges({ auth: auth.props });
      const badgeOptions = badges.flatMap((badge) =>
        badge.id === null ? [] : [{ label: badge.name ?? badge.id, value: badge.id }]
      );
      if (badgeOptions.length === 0) {
        return { options: [], disabled: false, placeholder: 'No badges found. Create one in Bettermode first.' };
      }
      return { options: badgeOptions, disabled: false };
    } catch (error) {
      return {
        options: [],
        disabled: true,
        placeholder: `Could not load badges: ${error instanceof Error ? error.message : 'unknown error'}`,
      };
    }
  },
});
