import { createAction, Property } from '@activepieces/pieces-framework';
import { joggAiAuth } from '../../..';
import { joggAiClient } from '../../common/client';
import { joggAiOutputSchemas } from '../../common/output-schemas';

export const aiListCustomAvatars = createAction({
  auth: joggAiAuth,
  name: 'ai_list_custom_avatars',
  displayName: 'List Custom Avatars',
  description: 'Lists your custom avatars with optional filters.',
  audience: 'ai',
  classification: 'SEARCH',
  outputSchema: joggAiOutputSchemas.aiListCustomAvatars,
  aiMetadata: {
    description:
      'Lists the account own (instant/custom) avatars, one page at a time, optionally filtered by name or status. Use it to pick an avatar id for Create Avatar Video with avatar type custom; only completed avatars can be used. has_more tells whether another page exists. Read-only.',
    idempotent: true,
  },
  props: {
    page: Property.Number({
      displayName: 'Page',
      description: 'Page number, starting at 1.',
      required: false,
    }),
    page_size: Property.Number({
      displayName: 'Page Size',
      description: 'Items per page (1-100). Defaults to 20.',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'Only avatars whose name matches.',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        options: [
          { label: 'Processing', value: 'processing' },
          { label: 'Completed', value: 'completed' },
          { label: 'Failed', value: 'failed' },
        ],
      },
    }),
  },
  async run(context) {
    const { page, page_size, name, status } = context.propsValue;
    const { items, hasMore } = await joggAiClient.requestPage({
      apiKey: context.auth.secret_text,
      path: '/v2/avatars/custom',
      op: 'list custom avatars',
      key: 'avatars',
      page,
      pageSize: page_size,
      filters: joggAiClient.compact({ name, status }),
    });
    return { avatars: items, has_more: hasMore };
  },
});
