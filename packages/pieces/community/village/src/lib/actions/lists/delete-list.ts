import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

export const deleteList = createAction({
  auth: villageAuth,
  name: 'delete_list',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete a List',
  description:
    'Permanently delete a list and all its items. This cannot be undone.',
  audience: 'both',
  aiMetadata: {
    description:
      'Permanently delete an entire list and all its items by list ID; this cannot be undone. To remove only specific entries while keeping the list, use Remove items from list instead. Effectively idempotent once deleted.',
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'List ID',
      description: 'Copy it from the output of List All Lists or Create a List.',
      required: true,
    }),
  },
  async run(context) {
    const { id } = context.propsValue;

    const response = await httpClient.sendRequest({
      method: HttpMethod.DELETE,
      url: `${VILLAGE_API_BASE_URL}/v2/lists/${encodeURIComponent(id)}`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
    });
    return response.body;
  },
});
