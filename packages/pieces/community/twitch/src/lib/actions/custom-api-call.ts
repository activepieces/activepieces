import { createCustomApiCallAction, HttpMethod, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { twitchAuth } from '../auth';
import { twitchCommon } from '../common';

const TWITCH_API_HOSTS = ['api.twitch.tv', 'id.twitch.tv'];
const CLEAR_CHAT_PATH = '/moderation/chat';

const base = createCustomApiCallAction({
  auth: twitchAuth,
  baseUrl: () => twitchCommon.baseUrl,
  props: {
    url: {
      description: `Full URL, or a path relative to ${twitchCommon.baseUrl}. Hosts outside the Twitch API are called without your access token.`,
      placeholder: '/users',
    },
    queryParams: {
      description: 'Appended to the URL as ?key=value. Most calls need broadcaster_id.',
    },
  },
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.access_token}`,
    'Content-Type': 'application/json',
    'Client-ID': auth.client_id,
  }),
});

const baseWithoutToken = createCustomApiCallAction({
  auth: twitchAuth,
  baseUrl: () => twitchCommon.baseUrl,
  authMapping: async () => ({ 'Content-Type': 'application/json' }),
});

export const twitchCustomApiCall = createAction({
  auth: twitchAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send any request to the Twitch Helix API (https://api.twitch.tv/helix) with this connection. Needs a method and a path such as /users. The access token is sent only to api.twitch.tv and id.twitch.tv, always over https; a full URL on another host is called without it. Returns the HTTP status, headers and body. Whether a retry is safe depends on the method and endpoint.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const { method, queryParams, failsafe } = context.propsValue;
    const { url, sendsToken } = resolveTarget(readUrl(context.propsValue));
    if (sendsToken && method === HttpMethod.DELETE && hasBlankMessageId({ url, queryParams })) {
      const error = new Error(
        'message_id is empty, so Twitch could clear the whole chat. Fill it in, or remove it to clear the chat on purpose.',
      );
      if (failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    const resolved = { ...context, propsValue: { ...context.propsValue, url: { url } } };
    return sendsToken ? base.run(resolved) : baseWithoutToken.run(resolved);
  },
});

function readUrl(propsValue: unknown): string {
  if (typeof propsValue !== 'object' || propsValue === null || !('url' in propsValue)) {
    return '';
  }
  const field = propsValue.url;
  if (typeof field !== 'object' || field === null || !('url' in field)) {
    return '';
  }
  return typeof field.url === 'string' ? field.url.trim() : '';
}

function resolveTarget(url: string): { url: string; sendsToken: boolean } {
  if (!/^https?:\/\//i.test(url)) {
    return { url, sendsToken: true };
  }
  const target = parseUrl(url);
  if (target === undefined || !TWITCH_API_HOSTS.includes(target.hostname)) {
    return { url, sendsToken: false };
  }
  target.protocol = 'https:';
  return { url: target.toString(), sendsToken: true };
}

function hasBlankMessageId({ url, queryParams }: { url: string; queryParams: unknown }): boolean {
  const target = parseUrl(/^https:\/\//.test(url) ? url : `${twitchCommon.baseUrl}/${url.replace(/^\//, '')}`);
  if (target === undefined || !target.pathname.replace(/\/+$/, '').endsWith(CLEAR_CHAT_PATH)) {
    return false;
  }
  const fromParams =
    typeof queryParams === 'object' && queryParams !== null && 'message_id' in queryParams
      ? [String(queryParams.message_id ?? '')]
      : [];
  return [...target.searchParams.getAll('message_id'), ...fromParams].some((value) => value.trim() === '');
}

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}
