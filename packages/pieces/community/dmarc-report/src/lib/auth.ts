import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { dmarcReportApi } from './common/client';

export const dmarcReportAuth = PieceAuth.SecretText({
  displayName: 'API Token',
  description: `1. Sign in at app.dmarcreport.com.
2. Click your profile icon and choose **API Tokens**.
3. Click **New Api Token**, tick the privileges the token should have, and save.
4. Copy the token and paste it here.

A token can only do what its privileges allow. Reading domains and reports needs the read privileges; **Add Domain** needs the privilege to create domains.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await dmarcReportApi.call({ apiKey: auth, method: HttpMethod.GET, path: '/accounts' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'DMARC Report could not be reached.' };
    }
  },
});
