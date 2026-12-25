import { createAction } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { phishnooAuth } from '../common/auth';

export const getProgress = createAction({
  auth: phishnooAuth,
  name: 'get_progress',
  displayName: 'Get Training Progress',
  description:
    'Reads assigned and completed security awareness training counts for a fictional team.',
  props: {},
  async run(context) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: 'https://api.phishnoo.nl/v1/progress',
      headers: {
        Authorization: `Bearer ${context.auth.secret_text}`,
        Accept: 'application/json',
      },
    });
    return response.body;
  },
});
