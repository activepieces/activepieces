import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const upsertGroup = createAction({
  auth: villageAuth,
  name: 'upsert_group',
  classification: 'WRITE',
  displayName: 'Create or Update Group',
  description:
    'Create a group, or update one you administer.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new group or update an existing one in a single write. Omit group_id to create (a new id is generated); pass an existing group_id to update its name/logo (requires admin permissions). Updating by a stable group_id is idempotent, but omitting it creates a fresh group on each call.',
    idempotent: true,
  },
  outputSchema: villageSchemas.upsertTeamOrGroup,
  propertyGroups: [
    {
      key: 'group',
      display: 'section',
      label: 'Group',
      icon: 'users',
      props: ['info', 'name', 'group_id', 'logo'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value:
        'Leave Group ID empty to create a group. Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'Up to 100 characters.',
      required: true,
    }),
    group_id: Property.ShortText({
      displayName: 'Group ID',
      description: 'Set it to update an existing group; copy it from List Groups.',
      required: false,
    }),
    logo: Property.ShortText({
      displayName: 'Logo',
      description: 'Link to the logo image.',
      placeholder: 'https://acme.com/logo.png',
      required: false,
    }),
  },
  async run(context) {
    const { name, group_id, logo } = context.propsValue;

    const body: Record<string, unknown> = { name };
    if (group_id) body['group_id'] = group_id;
    if (logo) body['logo'] = logo;

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/groups`,
      body,
    });
    return response;
  },
});
