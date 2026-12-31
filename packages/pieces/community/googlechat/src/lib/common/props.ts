import { MarkdownVariant, Property } from '@activepieces/pieces-framework';
import {
  ChatMembership,
  ChatSpace,
  DirectoryPerson,
  googleChatAPIService,
} from './requests';
import { googleChatApiAuth } from './constants';

export const triggerLimitsNotice = Property.MarkDown({
  variant: MarkdownVariant.WARNING,
  value:
    'Google stops sending events about 4 hours after you turn this flow on. Turn it off and on again to restart.\n\nUse one Google Chat trigger per Google account. Testing, turning on or turning off any Google Chat trigger stops the others. After a test, turn your live flow off and on again.',
});

export const projectsDropdown = (refreshers: string[]) =>
  Property.Dropdown({
    displayName: 'Google Cloud Project',
    description: 'The project that owns the Google OAuth app used to connect.',
    required: true,
    refreshers,
    auth: googleChatApiAuth,
    async options({ auth }: any) {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your Google account first',
          options: [],
        };
      }

      try {
        const projects = await googleChatAPIService.fetchProjects(
          auth.access_token
        );

        return toDropdownState({
          options: projects.flatMap((project) =>
            project.projectId
              ? [
                  {
                    label: project.name ?? project.projectId,
                    value: project.projectId,
                  },
                ]
              : []
          ),
          emptyPlaceholder: 'No projects found',
        });
      } catch (e) {
        console.error('Failed to fetch projects', e);
        return {
          options: [],
          placeholder: 'Unable to load projects',
        };
      }
    },
  });

export const spacesDropdown = ({
  refreshers,
  required = false,
}: {
  refreshers: string[];
  required?: boolean;
}) =>
  Property.Dropdown({
    auth: googleChatApiAuth,
    displayName: 'Space',
    description: required
      ? 'Named spaces only. Direct messages and group chats are not listed.'
      : 'Lists named spaces only. Empty: every space you are in.',
    required,
    refreshers,
    async options({ auth }: any) {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your Google account first',
          options: [],
        };
      }

      try {
        const spaces = await googleChatAPIService.fetchSpaces(
          auth.access_token
        );

        return toDropdownState({
          options: toSpaceOptions(spaces),
          emptyPlaceholder: 'No spaces found',
        });
      } catch (e) {
        console.error('Failed to fetch spaces', e);
        return {
          options: [],
          placeholder: 'Unable to load spaces',
        };
      }
    },
  });

export const allSpacesDropdown = ({
  refreshers,
  required = false,
}: {
  refreshers: string[];
  required?: boolean;
}) =>
  Property.Dropdown({
    auth: googleChatApiAuth,
    displayName: 'Space',
    description: 'Spaces, group chats and direct messages you are in.',
    required,
    refreshers,
    async options({ auth }: any) {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your Google account first',
          options: [],
        };
      }

      try {
        const spaces = await googleChatAPIService.fetchAllSpaces(
          auth.access_token
        );

        return toDropdownState({
          options: toSpaceOptions(spaces),
          emptyPlaceholder: 'No spaces found',
        });
      } catch (e) {
        console.error('Failed to fetch spaces', e);
        return {
          options: [],
          placeholder: 'Unable to load spaces',
        };
      }
    },
  });

export const directMessagesDropdown = ({
  refreshers,
  required = false,
}: {
  refreshers: string[];
  required?: boolean;
}) =>
  Property.Dropdown({
    auth: googleChatApiAuth,
    displayName: 'Direct Message',
    description: 'The one-to-one conversation to look up.',
    required,
    refreshers,
    async options({ auth }: any) {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your Google account first',
          options: [],
        };
      }

      try {
        const spaces = await googleChatAPIService.fetchDirectMessages(
          auth.access_token
        );

        return toDropdownState({
          options: toSpaceOptions(spaces),
          emptyPlaceholder: 'No direct messages found',
        });
      } catch (e) {
        console.error('Failed to fetch spaces', e);
        return {
          options: [],
          placeholder: 'Unable to load direct messages',
        };
      }
    },
  });

export const spacesMembersDropdown = (refreshers: string[]) =>
  Property.Dropdown({
    auth: googleChatApiAuth,
    displayName: 'Mentioned Person',
    description: 'Leave empty to catch mentions of anyone.',
    required: false,
    refreshers,
    async options({ auth, spaceId }) {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your Google account first',
          options: [],
        };
      }

      if (!spaceId || typeof spaceId !== 'string') {
        return {
          disabled: true,
          placeholder: 'Please select a space first',
          options: [],
        };
      }

      try {
        const [members, people] = await Promise.all([
          googleChatAPIService.fetchSpaceMembers(auth.access_token, spaceId),
          googleChatAPIService
            .fetchPeople(auth.access_token)
            .catch((): DirectoryPerson[] => []),
        ]);

        return toDropdownState({
          options: toMemberOptions({ members, people }),
          emptyPlaceholder: 'No members found',
        });
      } catch (e) {
        console.error('Failed to fetch space members', e);
        return {
          options: [],
          placeholder: 'Unable to load space members',
        };
      }
    },
  });

export const peoplesDropdown = ({
  refreshers,
  displayName = 'Person',
  description = 'From your Google Workspace directory. Lists up to 10,000 people.',
  required = true,
  advanced,
}: {
  refreshers: string[];
  displayName?: string;
  description?: string;
  required?: boolean;
  advanced?: boolean;
}) =>
  Property.Dropdown({
    auth: googleChatApiAuth,
    displayName,
    description,
    required,
    advanced,
    refreshers,
    async options({ auth }) {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your Google account first',
          options: [],
        };
      }

      try {
        const people = await googleChatAPIService.fetchPeople(
          auth.access_token
        );

        return toDropdownState({
          options: toPeopleOptions(people),
          emptyPlaceholder: 'No people found',
        });
      } catch (e) {
        console.error('Failed to fetch people', e);
        return {
          options: [],
          placeholder: 'Unable to load people',
        };
      }
    },
  });

export const threadsDropdown = ({
  refreshers,
  required = false,
}: {
  refreshers: string[];
  required?: boolean;
}) =>
  Property.Dropdown({
    auth: googleChatApiAuth,
    displayName: 'Thread',
    description: 'Empty: new thread. Lists only the 50 oldest messages; map newer ones.',
    required,
    refreshers,
    async options({ auth, spaceId }) {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your Google account first',
          options: [],
        };
      }

      if (!spaceId || typeof spaceId !== 'string') {
        return {
          disabled: true,
          placeholder: 'Please select a space first',
          options: [],
        };
      }

      if (!spaceId.startsWith('spaces/')) {
        return {
          disabled: true,
          placeholder: 'Invalid space ID format. Please select a valid space.',
          options: [],
        };
      }

      try {
        const threads = await googleChatAPIService.fetchThreads(
          auth.access_token,
          spaceId
        );

        const options = threads.map((thread: any) => ({
          label: thread.displayName || thread.name,
          value: thread.name,
        }));

        options.unshift({
          label: 'Start new thread',
          value: '',
        });

        return { options };
      } catch (e) {
        console.error('Failed to fetch threads', e);
        return {
          options: [],
          placeholder: 'Unable to load threads',
        };
      }
    },
  });

function toDropdownState({
  options,
  emptyPlaceholder,
}: {
  options: { label: string; value: string }[];
  emptyPlaceholder: string;
}) {
  return {
    options,
    ...(options.length === 0 ? { placeholder: emptyPlaceholder } : {}),
  };
}

function toSpaceOptions(spaces: ChatSpace[]) {
  return spaces.flatMap((space) =>
    space.name
      ? [
          {
            label: spaceLabel({ ...space, name: space.name }),
            value: space.name,
          },
        ]
      : []
  );
}

function spaceLabel(space: ChatSpace & { name: string }) {
  if (space.displayName) {
    return space.displayName;
  }

  const id = space.name.replace('spaces/', '');

  if (space.spaceType === 'DIRECT_MESSAGE') {
    return `Direct message (${id})`;
  }

  if (space.spaceType === 'GROUP_CHAT') {
    return `Group chat (${id})`;
  }

  return space.name;
}

function directoryName(person: DirectoryPerson) {
  const primaryName =
    person.names?.find((name) => name.metadata?.primary) ?? person.names?.[0];

  return primaryName?.displayName;
}

function toMemberOptions({
  members,
  people,
}: {
  members: ChatMembership[];
  people: DirectoryPerson[];
}) {
  const directoryNames = new Map(
    people.map((person) => [
      person.resourceName?.replace('people/', 'users/'),
      directoryName(person),
    ])
  );

  return members.flatMap(({ member }) =>
    member?.name
      ? [
          {
            label:
              directoryNames.get(member.name) ||
              member.displayName ||
              member.name,
            value: member.name,
          },
        ]
      : []
  );
}

function toPeopleOptions(people: DirectoryPerson[]) {
  return people.flatMap((person) => {
    const name = directoryName(person);

    if (!name || !person.resourceName) {
      return [];
    }

    const email = (
      person.emailAddresses?.find((address) => address.metadata?.primary) ??
      person.emailAddresses?.[0]
    )?.value;

    return [
      {
        label: email ? `${name} (${email})` : name,
        value: person.resourceName,
      },
    ];
  });
}
