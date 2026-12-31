import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const updateList = createAction({
  auth: villageAuth,
  name: 'update_list',
  classification: 'WRITE',
  displayName: 'Update a List',
  description:
    "Change a list's title or description. Fill in at least one; the list type cannot change.",
  audience: 'both',
  aiMetadata: {
    description:
      "Update an existing list's title and/or description by ID; at least one field must be supplied. Idempotent: applying the same values repeatedly yields the same result. The list type (people vs company) is fixed at creation and cannot be changed here.",
    idempotent: true,
  },
  outputSchema: villageSchemas.singleList,
  propertyGroups: [
    {
      key: 'list',
      display: 'section',
      label: 'List',
      icon: 'inbox',
      props: ['info', 'id', 'title', 'description'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    id: Property.ShortText({
      displayName: 'List ID',
      description: 'Copy it from the output of List All Lists or Create a List.',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'New title for the list.',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'New description for the list.',
      required: false,
    }),
  },
  async run(context) {
    const { id, title, description } = context.propsValue;

    const body: Record<string, unknown> = {};
    if (typeof title === 'string' && title.trim() !== '') body['title'] = title;
    if (typeof description === 'string' && description.trim() !== '') body['description'] = description;

    if (Object.keys(body).length === 0) {
      throw new Error('Fill in at least one of Title or Description.');
    }

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.PATCH,
      path: `/v2/lists/${encodeURIComponent(id)}`,
      body,
    });
    return response;
  },
});
