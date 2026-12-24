import {
  AuthenticationType,
  getAccessTokenOrThrow,
  httpClient,
  HttpMethod,
} from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { Client, isNotionClientError } from '@notionhq/client';
import type { NotionAuthValue, NotionBotUser, NotionError } from './types';

function baseUrl(): string {
  return 'https://api.notion.com/v1';
}

function getToken({ auth }: { auth: NotionAuthValue }): string {
  if (auth.type === AppConnectionType.CUSTOM_AUTH) {
    return auth.props.accessToken;
  }
  return getAccessTokenOrThrow(auth);
}

function create({
  auth,
  notionVersion = NOTION_VERSION,
}: {
  auth: NotionAuthValue;
  notionVersion?: string;
}): Client {
  return new Client({
    auth: getToken({ auth }),
    notionVersion,
  });
}

async function getBotUser({
  accessToken,
  timeout,
}: {
  accessToken: string;
  timeout?: number;
}): Promise<NotionBotUser> {
  const response = await httpClient.sendRequest<NotionBotUser>({
    method: HttpMethod.GET,
    url: `${baseUrl()}/users/me`,
    headers: {
      'Notion-Version': NOTION_VERSION,
    },
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: accessToken,
    },
    timeout,
  });
  return response.body;
}

function parseError({ error }: { error: unknown }): NotionError {
  return {
    message: error instanceof Error ? error.message : undefined,
    code: isNotionClientError(error) ? error.code : undefined,
    status:
      isNotionClientError(error) && 'status' in error
        ? error.status
        : undefined,
  };
}

function isExpiredAuth({ error }: { error: unknown }): boolean {
  const { status, code } = parseError({ error });
  return status === 401 || code === 'unauthorized';
}

function isForbidden({ error }: { error: unknown }): boolean {
  const { status, code, message } = parseError({ error });
  return (
    status === 403 ||
    code === 'restricted_resource' ||
    (message?.includes('permissions') ?? false)
  );
}

export const notionClient = {
  baseUrl,
  getToken,
  create,
  getBotUser,
  parseError,
  isExpiredAuth,
  isForbidden,
  expiredAuthMessage:
    'Notion rejected the connection (401). Reconnect Notion in Connections and try again.',
};

const NOTION_VERSION = '2022-02-22';
