import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall, requireId } from '../common/client';
import { BlotatoSubaccount } from '../common/platforms';
import { accountDropdown } from '../common/props';

export const listSubaccounts = createAction({
  auth: blotatoAuth,
  name: 'list_subaccounts',
  classification: 'READ',
  displayName: 'List Account Destinations',
  description:
    'List connected pages, channels, or business locations (subaccounts) for a social account.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns connected subaccounts (such as Facebook Pages, LinkedIn Pages, Slack/Discord channels, or Google Business locations) for a given Blotato accountId. Use List Pinterest Boards for Pinterest accounts. Idempotent read.',
    idempotent: true,
  },
  props: {
    accountId: accountDropdown({
      displayName: 'Social Account',
      description: 'Select the social account to list destinations for.',
    }),
  },
  async run(context) {
    const accountId = requireId(context.propsValue.accountId, 'Social Account ID');
    const response = await blotatoApiCall<{ items?: BlotatoSubaccount[] }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/users/me/accounts/${encodeURIComponent(accountId)}/subaccounts`,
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
