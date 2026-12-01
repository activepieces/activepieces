import { PieceAuth } from '@activepieces/pieces-framework';
import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { AGENTAPIGATE_BASE_URL, AGENTAPIGATE_CLIENT_SOURCE } from './client';

export const agentapigateAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    'Enter your AgentAPIGate API key (`aag_live_...` or scoped `aag_agent_...`) from https://agentapigate.ai.',
  required: true,
  validate: async ({ auth }) => {
    const trimmed = (auth || '').trim();
    if (!trimmed) {
      return {
        valid: false,
        error: 'API Key is required.',
      };
    }
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${AGENTAPIGATE_BASE_URL}/v1/balance`,
        authentication: {
          type: AuthenticationType.BEARER_TOKEN,
          token: trimmed,
        },
        headers: {
          Accept: 'application/json',
          'X-Client-Source': AGENTAPIGATE_CLIENT_SOURCE,
        },
      });
      return { valid: true };
    } catch (err) {
      return {
        valid: false,
        error:
          err instanceof Error
            ? `Failed to validate AgentAPIGate API key: ${err.message}`
            : 'Invalid AgentAPIGate API key.',
      };
    }
  },
});
