import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall, requireId } from '../common/client';
import { BlotatoSubaccount } from '../common/platforms';
import { accountDropdown } from '../common/props';

export const listPinterestBoards = createAction({
  auth: blotatoAuth,
  name: 'list_pinterest_boards',
  classification: 'READ',
  displayName: 'List Pinterest Boards',
  description: 'List Pinterest boards available for a connected Pinterest account.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns Pinterest boards (ID and name) available for a connected Pinterest account so you can pass a boardId into Create Post. Idempotent read.',
    idempotent: true,
  },
  props: {
    accountId: accountDropdown({
      displayName: 'Pinterest Account',
      description: 'Select a connected Pinterest account.',
      platformFilter: 'pinterest',
    }),
  },
  async run(context) {
    const accountId = requireId(context.propsValue.accountId, 'Pinterest Account ID');
    const response = await blotatoApiCall<{ items?: BlotatoSubaccount[] }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/social/pinterest/boards',
      queryParams: { accountId },
    });

    const items = Array.isArray(response.body?.items)
      ? response.body.items
      : [];
    return {
      count: items.length,
      items,
    };
  },
});
