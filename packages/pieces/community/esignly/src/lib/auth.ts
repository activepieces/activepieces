import { PieceAuth } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const esignlyAuth = PieceAuth.SecretText({
  displayName: 'eSignly API Key',
  description:
    'Generate a Test or Live API Key in your eSignly workspace: https://acc.esignly.com/?pane=api-settings&ref=activepieces\n\nNeed higher signing limits, unlimited templates, or AI Contract Intelligence? Upgrade anytime at https://acc.esignly.com/?pane=pricing&ref=activepieces',
  required: true,
  validate: async ({ auth }) => {
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: 'https://acc.esignly.com/api/v1/api/templates',
        headers: { Authorization: `Bearer ${auth}`, 'X-Api-Key': auth },
      });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Invalid eSignly API key. Create or copy your key at https://acc.esignly.com/?pane=api-settings&ref=activepieces',
      };
    }
  },
});
