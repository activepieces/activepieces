import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listTeamMembers = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_team_members',
  classification: 'SEARCH',
  displayName: 'List Team Members',
  description:
    'Returns the members of the workspace, with the IDs that assignments take.',
  audience: 'both',
  aiMetadata: {
    description:
      'List the members of your workspace with their role. Their id is what "Assign Conversation" takes.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_team_members',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
