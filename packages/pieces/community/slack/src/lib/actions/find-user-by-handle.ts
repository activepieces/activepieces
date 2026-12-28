import { slackAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { UsersListResponse, WebClient } from '@slack/web-api';
import { getBotToken, SlackAuthValue } from '../common/auth-helpers';
import { findUserByHandleActionOutputSchema } from '../output-schemas';

export const findUserByHandleAction = createAction({
  auth: slackAuth,
  name: 'slack-find-user-by-handle',
  classification: 'SEARCH',
  displayName: 'Find User by Handle',
  description: 'Finds a user by matching against their Slack handle.',
  audience: 'human',
  aiMetadata: { description: 'Look up a workspace member by their Slack handle (display name or username, without the leading @) and return that member; read-only and repeatable. Pick this when you only know the handle and need the user object or ID; use Find User by ID when you already have the user ID. Scans the full member list and errors if nobody matches or if more than one active member does. Capital letters are ignored and deactivated members are skipped.', idempotent: true },
  outputSchema: findUserByHandleActionOutputSchema,
  props: {
    handle: Property.ShortText({
      displayName: 'Handle',
      description: 'Display name or username, without the leading @.',
      placeholder: 'jane.doe',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const handle = propsValue.handle.trim().replace(/^@/, '').trim();
    if (!handle) {
      throw new Error('Handle is empty. Enter a display name or username.');
    }

    const client = new WebClient(getBotToken(auth as SlackAuthValue));
    const members = await listActiveMembers(client);
    const [match, ...otherMatches] = findMatches({ members, handle });

    if (!match) {
      throw new Error(`Could not find user with handle @${handle}`);
    }
    if (otherMatches.length > 0) {
      const matchedUsers = [match, ...otherMatches].map((member) => `@${member.name} (${member.id})`).join(', ');
      throw new Error(
        `More than one user matches "${handle}": ${matchedUsers}. Enter the username instead, or use Find User by ID.`
      );
    }
    return match;
  },
});

async function listActiveMembers(client: WebClient): Promise<SlackMember[]> {
  const members: SlackMember[] = [];
  for await (const page of client.paginate('users.list', {
    limit: 1000, // Only limits page size, not total number of results
  })) {
    const response = page as UsersListResponse;
    members.push(...(response.members ?? []).filter((member) => !member.deleted));
  }
  return members;
}

function findMatches({ members, handle }: { members: SlackMember[]; handle: string }): SlackMember[] {
  const lowerCaseHandle = handle.toLowerCase();
  const matchers: ((member: SlackMember) => boolean)[] = [
    (member) => member.profile?.display_name === handle,
    (member) => member.profile?.display_name?.toLowerCase() === lowerCaseHandle,
    (member) => member.name?.toLowerCase() === lowerCaseHandle,
  ];
  return matchers.map((matches) => members.filter(matches)).find((found) => found.length > 0) ?? [];
}

type SlackMember = NonNullable<UsersListResponse['members']>[number];
