import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

const MAX_ENTITY_IDS = 1000;

export const checkListMembership = createAction({
  auth: villageAuth,
  name: 'check_list_membership',
  classification: 'SEARCH',
  displayName: 'Check List Membership',
  description:
    'Find which lists contain the given people or companies. Ones in no list are left out.',
  audience: 'both',
  aiMetadata: {
    description:
      'For up to 1000 entity IDs (all people or all companies), look up which lists each one belongs to. Read-only and idempotent despite using POST. Use to reverse the list-to-members relationship — finding an entity\'s memberships rather than reading a list\'s contents.',
    idempotent: true,
  },
  outputSchema: villageSchemas.checkListMembership,
  propertyGroups: [
    {
      key: 'entities',
      display: 'section',
      label: 'Entities',
      icon: 'users',
      props: ['entity_type', 'entity_ids'],
    },
  ],
  props: {
    entity_ids: Property.Array({
      displayName: 'Entity IDs',
      description: 'Person or company IDs to check, up to 1,000.',
      required: true,
    }),
    entity_type: Property.StaticDropdown({
      displayName: 'Entity Type',
      description: 'What the IDs below belong to.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'People', value: 'people', description: 'Person IDs', icon: 'user' },
          { label: 'Companies', value: 'company', description: 'Company IDs', icon: 'tag' },
        ],
      },
    }),
  },
  async run(context) {
    const { entity_ids, entity_type } = context.propsValue;

    const ids = villageApi.stringList(entity_ids);
    if (ids.length === 0) {
      throw new Error('At least one entity ID is required');
    }
    if (ids.length > MAX_ENTITY_IDS) {
      throw new Error(`Maximum ${MAX_ENTITY_IDS} entity IDs per request`);
    }

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/lists/check-membership`,
      body: {
        entity_ids: ids,
        entity_type,
      },
    });
    return response;
  },
});
