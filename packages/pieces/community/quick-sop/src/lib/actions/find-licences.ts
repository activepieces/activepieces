import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { Page, quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const findLicencesAction = createAction({
  auth: quickSopAuth,
  name: 'find_licences',
  displayName: 'Find Licences',
  description: 'Lists licences and certificates, soonest expiry first.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description: 'List licences and certificates, optionally only expired, expiring within 60 days, valid or with no expiry.',
    idempotent: true,
  },
  props: {
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        options: [
          { label: 'Expiring within 60 days', value: 'expiring' },
          { label: 'Expired', value: 'expired' },
          { label: 'Valid', value: 'valid' },
          { label: 'No expiry', value: 'no_expiry' },
        ],
      },
    }),
    limit: quickSopProps.limit(),
  },
  async run({ auth, propsValue }) {
    const page = await quickSopClient.request<Page<Record<string, unknown>>>({
      auth,
      method: HttpMethod.GET,
      path: '/v1/certificates',
      query: { status: propsValue.status, limit: propsValue.limit },
    });
    return page.data;
  },
});
