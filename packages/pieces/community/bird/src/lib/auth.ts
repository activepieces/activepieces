import { HttpMethod } from '@activepieces/pieces-common';
import { AppConnectionType, PieceAuth } from '@activepieces/pieces-framework';
import { birdClient } from './common/client';
import type { BirdAuthValue, BirdWorkspace } from './common/types';

async function getWorkspace({
  auth,
}: {
  auth: BirdAuthValue;
}): Promise<BirdWorkspace> {
  return await birdClient.request<BirdWorkspace>({
    auth,
    method: HttpMethod.GET,
    path: '/v1/workspace',
  });
}

async function validateConnection({ auth }: { auth: BirdAuthValue }) {
  try {
    await getWorkspace({ auth });
    return { valid: true as const };
  } catch (error) {
    return {
      valid: false as const,
      error:
        error instanceof Error
          ? error.message
          : 'Bird could not validate this connection.',
    };
  }
}

async function connectionIdentifier({ auth }: { auth: BirdAuthValue }) {
  try {
    const workspace = await getWorkspace({ auth });
    const region = birdClient.region({ auth });
    return workspace.name?.trim()
      ? `${workspace.name} · ${region}`
      : `Bird · ${region}`;
  } catch {
    return undefined;
  }
}

export const birdAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your API key:
1. Sign in to your [Bird dashboard](https://bird.com/dashboard) and go to **Platform tools > API keys**.
2. Click **Create key** and add these scopes:
   - **workspace**: read (required)
   - **emails**, **sms**, **whatsapp**, **verify**: write, for the channels you use
   - **email_management**, **sms_management**, **whatsapp_management**: read, to pick templates
3. Copy the key (it starts with \`bk_eu1_\` or \`bk_us1_\`) and paste it here. Bird shows it only once.

Using the older app.bird.com platform? Use the **MessageBird** piece instead.`,
  required: true,
  validate: ({ auth }) =>
    validateConnection({
      auth: { type: AppConnectionType.SECRET_TEXT, secret_text: auth },
    }),
  getConnectionIdentifier: ({ auth }) =>
    connectionIdentifier({
      auth: { type: AppConnectionType.SECRET_TEXT, secret_text: auth },
    }),
});

