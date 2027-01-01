import { createAction } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { phishnooAuth } from '../common/auth';

export const getScores = createAction({
  auth: phishnooAuth,
  name: 'get_scores',
  displayName: 'Get Human Firewall Score',
  description:
    'Reads the synthetic Human Firewall Score from Deep Reporting (0-100 scale) via the Phishnoo Sandbox API.',
  props: {},
  async run(context) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: 'https://api.phishnoo.nl/v1/scores',
      headers: {
        Authorization: `Bearer ${context.auth.secret_text}`,
        Accept: 'application/json',
      },
    });
    return response.body;
  },
});
