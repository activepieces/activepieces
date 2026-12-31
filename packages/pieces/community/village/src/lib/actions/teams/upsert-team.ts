import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const upsertTeam = createAction({
  auth: villageAuth,
  name: 'upsert_team',
  classification: 'WRITE',
  displayName: 'Create or Update Team',
  description:
    'Create a team, or update the team that has the same name.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a team, or update an existing one when a team with the same name already exists since the team ID is derived from the name. Idempotent by stable name: repeating the same name and fields converges to one team rather than creating duplicates (updating requires admin permission on that team).',
    idempotent: true,
  },
  outputSchema: villageSchemas.upsertTeamOrGroup,
  propertyGroups: [
    {
      key: 'team',
      display: 'section',
      label: 'Team',
      icon: 'users',
      props: ['name', 'logo'],
    },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      description: 'Up to 100 characters. An existing team with this name is updated.',
      required: true,
    }),
    logo: Property.ShortText({
      displayName: 'Logo',
      description: 'Link to the logo image.',
      placeholder: 'https://acme.com/logo.png',
      required: false,
    }),
  },
  async run(context) {
    const { name, logo } = context.propsValue;

    const body: Record<string, unknown> = { name };
    if (typeof logo === 'string' && logo.trim().length > 0) body['logo'] = logo.trim();

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/teams`,
      body,
    });
    return response;
  },
});
