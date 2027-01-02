import {
  AuthenticationType,
  httpClient,
  HttpError,
  HttpMethod,
} from '@activepieces/pieces-common';
import { PieceAuth, Property, tryCatch } from '@activepieces/pieces-framework';
import { conquerorUrl } from './common/api-url';

export const conquerorAuth = PieceAuth.CustomAuth({
  displayName: 'Conqueror Connection',
  description: `Connect your Conqueror workspace with an API key.

**How to get your API key:**
1. Log in to Conqueror.
2. Go to **Developers > API keys**.
3. Click **Create API key** and copy it. It starts with \`cq_\`.

The key acts as you in that workspace, so every lookup is billed to the workspace's Conqueror plan.`,
  required: true,
  props: {
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description:
        'Create it in Conqueror under Developers > API keys. It starts with cq_.',
      required: true,
    }),
    baseUrl: Property.ShortText({
      displayName: 'Server URL',
      description:
        'Change only if you self-host Conqueror. Leave empty to use https://winwith.conquerorapp.com.',
      required: false,
      defaultValue: conquerorUrl.DEFAULT_SERVER_URL,
    }),
  },
  validate: async ({ auth }) => {
    const { error } = await tryCatch(() => fetchMe({ apiKey: auth.apiKey, baseUrl: auth.baseUrl }));
    if (error === null) {
      return { valid: true };
    }
    return {
      valid: false,
      error:
        error instanceof HttpError && error.response.status === 401
          ? 'This API key is invalid or was revoked. Create a new one in Conqueror under Developers > API keys.'
          : 'Could not reach Conqueror. Check the API key and the Server URL.',
    };
  },
  getConnectionIdentifier: async ({ auth }) => {
    const { data } = await tryCatch(() => fetchMe({ apiKey: auth.apiKey, baseUrl: auth.baseUrl }));
    return data?.userEmail ?? undefined;
  },
});

async function fetchMe({
  apiKey,
  baseUrl,
}: {
  apiKey: string;
  baseUrl: string | undefined;
}): Promise<MeResponse> {
  const response = await httpClient.sendRequest<MeResponse>({
    method: HttpMethod.GET,
    url: `${conquerorUrl.apiBaseUrl(baseUrl)}/me`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: apiKey,
    },
  });
  return response.body;
}

type MeResponse = {
  userId: string;
  userEmail: string;
  organizationId: string;
};
