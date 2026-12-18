import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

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
      throw new Error('At least one field must be provided for update (title or description)');
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.PATCH,
      url: `${VILLAGE_API_BASE_URL}/v2/lists/${encodeURIComponent(id)}`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body,
    });
    return response.body;
  },
});
