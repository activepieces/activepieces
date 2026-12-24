import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const deleteSite = createAction({
  name: 'delete_site',
  displayName: 'Delete Site',
  description: 'Permanently delete a site and all of its data. Needs an API token with full (Admin) access.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Permanently delete a Fathom Analytics site and all its analytics data, by site ID. This cannot be undone. Needs a full-access token. Not idempotent: a second call for the same site fails with not found.',
    idempotent: false,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.deleted,
  props: {
    site_id: fathomProps.site({ description: 'The site to delete. All of its data is deleted too.' }),
  },
  async run({ auth, propsValue }) {
    return fathomClient.request<Record<string, unknown>>({
      token: auth.secret_text,
      method: HttpMethod.DELETE,
      path: ['sites', fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' })],
      operation: 'delete the site',
    });
  },
});
