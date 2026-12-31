import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { netsuiteAuth } from '../auth';
import { NetSuiteClient } from '../common/client';

export const getVendor = createAction({
  name: 'getVendor',
  classification: 'READ',
  auth: netsuiteAuth,
  displayName: 'Get Vendor',
  description: 'Gets one vendor by its internal ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches a single vendor record from NetSuite by its internal record ID. Use when you already have the vendor ID and need its full details; this is a read-only lookup that is safe to repeat.',
    idempotent: true,
  },
  props: {
    vendorId: Property.ShortText({
      displayName: 'Vendor ID',
      required: true,
      description: "The number after id= in the vendor's NetSuite page URL.",
      placeholder: '1234',
    }),
  },
  async run(context) {
    const client = new NetSuiteClient(context.auth.props);
    const { vendorId } = context.propsValue;

    return client.makeRequest({
      method: HttpMethod.GET,
      url: `${client.baseUrl}/services/rest/record/v1/vendor/${vendorId}`,
    });
  },
});
