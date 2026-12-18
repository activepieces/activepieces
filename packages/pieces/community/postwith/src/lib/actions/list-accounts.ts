import { createAction } from '@activepieces/pieces-framework';
import { postwithAuth } from '../common/auth';
import { listAccounts } from '../common/client';

export const listAccountsAction = createAction({
  auth: postwithAuth,
  name: 'list_accounts',
  displayName: 'List Accounts',
  description: 'Lists the social accounts connected to Postwith, with which ones can post.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists the Instagram, Facebook, TikTok, YouTube, Pinterest, Threads and LinkedIn accounts connected to Postwith, with each account ID, network, name and whether it can post now. Use it to find the account IDs that Create Post needs.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    const accounts = await listAccounts(context.auth.secret_text);
    return { accounts };
  },
});
