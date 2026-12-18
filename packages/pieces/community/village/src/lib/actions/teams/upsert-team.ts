import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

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
    if (logo) body['logo'] = logo;

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/teams`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body,
    });
    return response.body;
  },
});
