import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { NEXAPILOT_API_BASE } from './common/client';

export const nexapilotAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description: `Generate a scoped API key in **NexaPilot → Settings → Developers** (https://nexapilot.xyz/developers). Keys start with \`np_live_\`.`,
  validate: async ({ auth }) => {
    const key = (auth ?? '').trim();
    if (!/^np_live_[0-9a-f]{64}$/.test(key)) {
      return {
        valid: false,
        error: 'API key must start with np_live_ followed by 64 hex characters.',
      };
    }
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${NEXAPILOT_API_BASE}/v1/customers?limit=1`,
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: 'application/json',
        },
      });
      return { valid: true };
    } catch (e) {
      return {
        valid: false,
        error: `Could not authenticate with NexaPilot API: ${e instanceof Error ? e.message : String(e)}`,
      };
    }
  },
});
