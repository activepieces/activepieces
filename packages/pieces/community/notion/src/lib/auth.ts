import {
  OAuth2AuthorizationMethod,
  PieceAuth,
} from '@activepieces/pieces-framework';
import { notionClient } from './common/client';
import type { NotionGrant } from './common/types';

export const notionOAuth2Auth = PieceAuth.OAuth2({
  authUrl: 'https://api.notion.com/v1/oauth/authorize',
  tokenUrl: 'https://api.notion.com/v1/oauth/token',
  scope: [],
  extra: {
    owner: 'user',
  },
  authorizationMethod: OAuth2AuthorizationMethod.HEADER,
  required: true,
  getConnectionIdentifier: async ({ auth }) =>
    labelOf(auth.data) || fetchBotLabel(auth.access_token),
});

const notionCustomAuth = PieceAuth.CustomAuth({
  displayName: 'Access Token',
  description: `1. Open [My integrations](https://www.notion.so/my-integrations) and create an internal integration.
2. Copy its Internal Integration Secret and paste it below.
3. In Notion, open each page or database you want to use and share it with the integration.`,
  required: true,
  props: {
    accessToken: PieceAuth.SecretText({
      displayName: 'Internal Integration Secret',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      await notionClient.getBotUser({ accessToken: auth.accessToken });
      return { valid: true };
    } catch (e) {
      return {
        valid: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  },
  getConnectionIdentifier: async ({ auth }) => fetchBotLabel(auth.accessToken),
});

export const notionAuth = [notionOAuth2Auth, notionCustomAuth];

function labelOf(grant: NotionGrant | undefined): string | undefined {
  return (
    grant?.owner?.user?.person?.email ||
    grant?.workspace_name ||
    grant?.owner?.user?.name ||
    undefined
  );
}

async function fetchBotLabel(token: string): Promise<string | undefined> {
  try {
    const { bot } = await notionClient.getBotUser({
      accessToken: token,
      timeout: 5000,
    });
    return labelOf(bot);
  } catch {
    return undefined;
  }
}
