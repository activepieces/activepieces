import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from './common/client';

const markdownDescription = `
1. Log in to [Campaign Monitor](https://www.campaignmonitor.com).
2. Click your profile image at the top right and choose **Account settings**.
3. Open **API keys** and copy your key.
`;

export const campaignMonitorAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: markdownDescription,
  required: true,
  validate: async ({ auth }) => {
    try {
      await makeRequest({
        auth: { apiKey: auth },
        method: HttpMethod.GET,
        path: '/systemdate.json',
      });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error:
          'Invalid API key. Copy it from Account Settings → API keys in Campaign Monitor.',
      };
    }
  },
});
