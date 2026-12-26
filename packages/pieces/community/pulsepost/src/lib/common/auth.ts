import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { pulsepostApi } from './client';

export const pulsepostAuth = PieceAuth.CustomAuth({
  displayName: 'PulsePost Connection',
  required: true,
  props: {
    api_key: PieceAuth.SecretText({
      displayName: 'API Key',
      description: `To get your API key:
1. Sign in at [nindzia.com](https://nindzia.com)
2. Open **Settings > Public API**
3. Copy your workspace API key`,
      required: true,
    }),
    base_url: Property.ShortText({
      displayName: 'Base URL',
      description:
        'Leave as `https://nindzia.com`. Keys that start with `pp_` use `https://v2.nindzia.com` automatically. Change it only if PulsePost support gave you a different server address.',
      required: false,
      defaultValue: 'https://nindzia.com',
    }),
  },
  validate: async ({ auth }) => {
    try {
      await pulsepostApi.listChannels({
        apiKey: auth.api_key,
        baseUrl: auth.base_url,
      });
      return { valid: true };
    } catch (e) {
      return {
        valid: false,
        error:
          e instanceof Error && e.message.startsWith('Base URL')
            ? e.message
            : 'Invalid API key or base URL. Copy the key again from PulsePost > Settings > Public API.',
      };
    }
  },
});
