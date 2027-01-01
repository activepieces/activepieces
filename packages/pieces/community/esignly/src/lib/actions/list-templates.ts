import { createAction } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { esignlyAuth } from '../auth';

export const listTemplates = createAction({
  auth: esignlyAuth,
  name: 'list_templates',
  displayName: 'List Reusable Templates',
  description: 'Retrieve all reusable eSignly templates available in your account.',
  props: {},
  async run({ auth }) {
    const res = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: 'https://acc.esignly.com/api/v1/api/templates',
      headers: { Authorization: `Bearer ${auth}`, 'X-Api-Key': String(auth) },
    });
    return res.body;
  },
});
