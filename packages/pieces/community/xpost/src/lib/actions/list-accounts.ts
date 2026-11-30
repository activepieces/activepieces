import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { xpostAuth } from '../auth';
import { xpostClient } from '../common/client';
import { xpostPlatformNames } from '../common/props';

export const listAccounts = createAction({
  auth: xpostAuth,
  name: 'list_accounts',
  classification: 'SEARCH',
  displayName: 'List Accounts',
  description: 'List the social accounts connected to your xpost project.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists the social accounts connected in xpost, with the reference to pass to Create Post (for example "x:somebody") and whether each still works. Read-only.',
    idempotent: true,
  },
  props: {},
  async run({ auth }) {
    const response = await xpostClient.request<{ data: AccountRow[] }>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: '/social-accounts',
    });
    return response.data.map((account) => ({
      id: account.id,
      ref: account.ref ?? account.id,
      platform: account.platform,
      platform_name: xpostPlatformNames[account.platform] ?? account.platform,
      username: account.username,
      status: account.status,
      needs_reconnect: account.status !== 'active',
    }));
  },
});

type AccountRow = { id: string; ref?: string; platform: string; username: string; status: string };
