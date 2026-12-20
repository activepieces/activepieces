import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const leaveTeam = createAction({
  auth: villageAuth,
  name: 'leave_team',
  classification: 'DESTRUCTIVE',
  displayName: 'Leave Team',
  description:
    'Leave a team you are a member of. Village refuses to let the last member of a team leave (it would delete the team), and admins of paid teams cannot leave — use Cancel Plan instead.',
  audience: 'both',
  aiMetadata: {
    description:
      'Remove the authenticated user from a team by team ID. Not idempotent: leaving the same team again fails since membership is already gone. The last member of a team cannot leave this way (Village answers 409), and admins of paid teams cannot leave either.',
    idempotent: false,
  },
  outputSchema: villageSchemas.leaveTeam,
  props: {
    team_id: Property.ShortText({
      displayName: 'Team ID',
      description: 'ID of the team to leave',
      required: true,
    }),
  },
  async run(context) {
    const { team_id } = context.propsValue;

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/teams/leave`,
      body: { team_id },
    });
    return response;
  },
});
