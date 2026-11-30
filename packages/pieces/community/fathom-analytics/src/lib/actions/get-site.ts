import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomSite } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const getSite = createAction({
  name: 'get_site',
  displayName: 'Get Site',
  description: 'Retrieve details for a specific site by its ID.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fetch one Fathom Analytics site by its site ID (e.g. CDBUGS): name, sharing setting, timezone and creation time. Call List Sites first if you only know the site name. Read-only and safe to repeat.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.site,
  props: {
    site_id: fathomProps.site(),
  },
  async run({ auth, propsValue }) {
    return fathomClient.request<FathomSite>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: ['sites', fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' })],
      operation: 'get the site',
    });
  },
});
