import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { callClickUpApi } from '../../common';
import { clickupAuth } from '../../auth';
import { membersOutputSchema } from '../../output-schemas';

export const clickupGetListMembers = createAction({
  auth: clickupAuth,
  name: 'clickup_get_list_members',
  classification: 'SEARCH',
  description: 'List the members added directly to a ClickUp list',
  audience: 'ai',
  aiMetadata: {
    description:
      'Read-only: list the people added directly to a specific ClickUp list, returning their user IDs and names. Safe to call repeatedly. Only people added directly are returned, not those who have access through the space, folder or workspace; use List Workspace Members to find everyone.',
    idempotent: true,
  },
  displayName: 'Get List Members',
  outputSchema: membersOutputSchema,
  props: {
    list_id: Property.ShortText({
      description: 'The ID of the list to read members for',
      displayName: 'List ID',
      required: true,
    }),
  },
  async run(configValue) {
    const { list_id } = configValue.propsValue;
    const response = await callClickUpApi(
      HttpMethod.GET,
      `list/${list_id}/member`,
      getAccessTokenOrThrow(configValue.auth),
      {}
    );

    return response.body;
  },
});
