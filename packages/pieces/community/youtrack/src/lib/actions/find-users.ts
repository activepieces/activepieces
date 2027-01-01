import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { youtrackAuth } from '../auth';
import { LIST_LIMIT_DEFAULT, LIST_LIMIT_MAX } from '../common';
import { youtrackClient } from '../common/client';
import { findUsersActionOutputSchema } from '../output-schemas';

export const findUsersAction = createAction({
  auth: youtrackAuth,
  name: 'find_users',
  classification: 'SEARCH',
  outputSchema: findUsersActionOutputSchema,
  displayName: 'Find Users',
  description: 'Finds YouTrack users by name, login or email.',
  audience: 'both',
  aiMetadata: {
    description:
      `Find YouTrack users whose name, login or email matches the search text (leave empty to list users), returning ID, login, full name and email. Use the login for an Assignee in Create Issue or Update Issue custom fields or the Author of Log Work on Issue, and the ID for Add User to Project Team. Returns items plus hasMore; Skip and Limit count matching users. With search text, at most the first ${youtrackClient.SEARCH_MAX_ROWS} users are checked, and scanLimitReached is true when more were not checked (use a more specific name, login or email). Read-only and idempotent.`,
    idempotent: true,
  },
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Who to find', icon: 'user', props: ['info', 'query'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit', 'skip'] },
  ],
  props: {
    info: Property.MarkDown({ variant: MarkdownVariant.INFO, value: `A search checks the first ${youtrackClient.SEARCH_MAX_ROWS} users. **Scan Limit Reached** in the output is true when there were more.` }),
    query: Property.ShortText({ displayName: 'Search', description: 'Name, login or email. Empty lists all users.', placeholder: 'jane.doe', required: false }),
    limit: Property.Number({ displayName: 'Limit', description: `Up to ${LIST_LIMIT_MAX}. Empty returns ${LIST_LIMIT_DEFAULT}.`, required: false, width: 'half' }),
    skip: Property.Number({ displayName: 'Skip', description: 'Skip this many to read the next page.', required: false, width: 'half' }),
  },
  async run(context) {
    const search = youtrackClient.optionalText(context.propsValue.query);
    const limit = youtrackClient.boundedLimit({ value: context.propsValue.limit, fallback: LIST_LIMIT_DEFAULT, max: LIST_LIMIT_MAX });
    if (search === undefined) {
      const { items, hasMore } = await youtrackClient.listPage({
        auth: context.auth,
        path: '/users',
        query: { fields: USER_FIELDS },
        limit,
        skip: context.propsValue.skip,
        operation: 'find users',
      });
      return { items: items.map(userRow), hasMore, scanLimitReached: false };
    }
    const { items, hasMore, scanLimitReached } = await youtrackClient.searchPage({
      auth: context.auth,
      path: '/users',
      query: { fields: USER_FIELDS, query: search },
      limit,
      skip: context.propsValue.skip,
      matches: (row) => youtrackClient.matchesSearchText({ row, text: search, keys: ['login', 'fullName', 'email'] }),
      operation: 'find users',
    });
    return { items: items.map(userRow), hasMore, scanLimitReached };
  },
});

function userRow(u: Record<string, unknown>) {
  return {
    id: u['id'] ?? null,
    login: u['login'] ?? null,
    fullName: u['fullName'] ?? null,
    email: u['email'] ?? null,
    banned: u['banned'] ?? null,
    guest: u['guest'] ?? null,
    online: u['online'] ?? null,
  };
}

const USER_FIELDS = 'id,login,fullName,email,banned,guest,online';
