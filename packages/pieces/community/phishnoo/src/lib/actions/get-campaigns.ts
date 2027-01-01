import { createAction } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { phishnooAuth } from '../common/auth';

export const getCampaigns = createAction({
  auth: phishnooAuth,
  name: 'get_campaigns',
  displayName: 'Get Phishing Campaigns',
  description:
    'Reads aggregate results from a synthetic Phishnoo security awareness campaign.',
  props: {},
  async run(context) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: 'https://api.phishnoo.nl/v1/campaigns',
      headers: {
        Authorization: `Bearer ${context.auth.secret_text}`,
        Accept: 'application/json',
      },
    });
    return response.body;
  },
});
