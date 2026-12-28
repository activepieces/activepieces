import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  httpClient,
  HttpMethod,
} from '@activepieces/pieces-common';
import { activePieceAuth } from '../auth';

export const updateProject = createAction({
  name: 'update_project',
  classification: 'WRITE',
  auth: activePieceAuth,
  displayName: 'Update Project',
  description: 'Renames an existing project on your platform.',
  audience: 'both',
  aiMetadata: {
    description:
      'Update an existing project on an Activepieces platform, identified by its project id, setting its display name, notification status, and team-member limit. Use when reconfiguring a known project rather than creating one. Requires the target project id; idempotent — repeating with the same values leaves the project in the same state.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'project',
      display: 'section',
      label: 'Project to Update',
      icon: 'tag',
      props: ['id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['changes_info', 'display_name'],
    },
  ],
  props: {
    id: Property.ShortText({
      displayName: 'Project ID',
      description: 'Copy it from the List Projects output or the project URL.',
      placeholder: '8hfKOpm3kY1yAi1ApYOa1',
      required: true,
    }),
    changes_info: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    display_name: Property.ShortText({
      displayName: 'Project Name',
      description: "New name. Can't contain . or /.",
      placeholder: 'Marketing Team',
      required: false,
    }),
    notify_status: Property.StaticDropdown({
      displayName: 'Notify Status',
      description: 'No longer used: the platform API ignores this setting.',
      required: false,
      advanced: true,
      options: {
        options: [
          {
            label: 'Always notify',
            value: 'ALWAYS',
          },
          {
            label: 'Never notify',
            value: 'NEVER',
          },
        ],
      },
    }),
    team_members: Property.Number({
      displayName: 'Team Members',
      description: 'No longer used: the platform API ignores this setting.',
      required: false,
      advanced: true,
    }),
  },
  async run({ propsValue, auth }) {
    const response = await httpClient.sendRequest<string[]>({
      method: HttpMethod.POST,
      url: `${auth.props.baseApiUrl}/projects/${propsValue['id']}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.props.apiKey,
      },
      body: {
        displayName: propsValue['display_name'] || undefined,
        plan: {
          teamMembers: propsValue['team_members'],
        },
      },
    });

    return response.body;
  },
});
