import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const createList = createAction({
  auth: villageAuth,
  name: 'create_list',
  classification: 'WRITE',
  displayName: 'Create a List',
  description:
    'Create a new list for people or companies. Your plan may limit how many lists you can have.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new people or company list, making the caller its owner. Not idempotent: each call creates a separate list even with the same title, and the entity type is fixed at creation. Subscription plan limits may cap how many lists can exist.',
    idempotent: false,
  },
  outputSchema: villageSchemas.singleList,
  propertyGroups: [
    {
      key: 'details',
      display: 'section',
      label: 'List Details',
      icon: 'text',
      props: ['title', 'description'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Options',
      icon: 'sliders',
      props: ['type', 'is_public'],
    },
  ],
  props: {
    title: Property.ShortText({
      displayName: 'Title',
      description: 'The name of the list.',
      placeholder: 'Q3 target accounts',
      required: true,
    }),
    type: Property.StaticDropdown({
      displayName: 'Type',
      description: 'What the list holds.',
      width: 'half',
      required: false,
      defaultValue: 'people',
      options: {
        options: [
          { label: 'People', value: 'people' },
          { label: 'Companies', value: 'company' },
        ],
      },
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'Shown under the list title.',
      required: false,
    }),
    is_public: Property.Checkbox({
      displayName: 'Public',
      description: 'Make the list public.',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const { title, type, description, is_public } = context.propsValue;

    const body: Record<string, unknown> = { title };
    if (type) body['type'] = type;
    if (description !== undefined) body['description'] = description;
    if (is_public !== undefined) body['is_public'] = is_public;

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/lists`,
      body,
    });
    return response;
  },
});
