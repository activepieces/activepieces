import { createAction } from '@activepieces/pieces-framework';
import { sendyApi } from '../api';
import { sendyAuth } from '../auth';

export const getBrandsAction = createAction({
  name: 'get_brands',
  classification: 'SEARCH',
  auth: sendyAuth,
  displayName: 'Get Brands',
  description: 'List the brands in your Sendy installation.',
  audience: 'both',
  aiMetadata: { description: 'Retrieves all brands configured in the connected Sendy installation. Use to see which brands exist in the installation; every other action uses the connection\'s own brand. Takes no input and is read-only and idempotent.', idempotent: true },
  props: {},
  async run(context) {
    return await sendyApi.getBrands({ auth: context.auth });
  },
});
