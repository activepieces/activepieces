import { createAction } from '@activepieces/pieces-framework';
import { blotatoAuth } from '../common/auth';
import { fetchConnectedAccounts } from '../common/props';

export const listAccounts = createAction({
  auth: blotatoAuth,
  name: 'list_accounts',
  classification: 'READ',
  displayName: 'List Connected Accounts',
  description: 'List all connected social media accounts in your Blotato workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns all social media accounts connected to Blotato along with their account IDs, platforms, usernames, and display names. Use to find an accountId before calling Create Post or listing subaccounts. Idempotent read.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    const items = await fetchConnectedAccounts(context.auth);
    return {
      count: items.length,
      items,
    };
  },
});
