import { HttpMethod, httpClient, AuthenticationType } from '@activepieces/pieces-common';
import { PieceAuth, Property, OAuth2PropertyValue } from '@activepieces/pieces-framework';

export const FFA_API = 'https://api.footballfanapp.com';

export const footballFanAuth = PieceAuth.OAuth2({
  description:
    'Connect your Football Fan account. On a self-hosted Activepieces, ask for an app on Football Fan › Settings › Developers and use its client ID and secret.',
  authUrl: 'https://app.footballfanapp.com/connect',
  tokenUrl: 'https://api.footballfanapp.com/oauth/token',
  required: true,
  pkce: true,
  pkceMethod: 'S256',
  scope: ['posts.write', 'comments', 'stats.read', 'wallet.read'],
});

export const requestId = () =>
  `ap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Json = Record<string, unknown>;

async function send(token: string, method: HttpMethod, path: string, body?: Json, confirm?: string) {
  return httpClient.sendRequest<Json>({
    method,
    url: `${FFA_API}${path}`,
    authentication: { type: AuthenticationType.BEARER_TOKEN, token },
    headers: confirm ? { 'x-ffa-confirm': confirm } : {},
    ...(body !== undefined ? { body } : {}),
  });
}

/**
 * One call as the fan's connected app. A change the fan must allow first comes back as 202 with a
 * request id: wait up to 60 seconds for the fan to tap Allow in Football Fan, then send it again
 * with the confirmation header.
 */
export async function footballFanRequest(
  auth: OAuth2PropertyValue,
  method: HttpMethod,
  path: string,
  body?: Json,
): Promise<Json> {
  const token = auth.access_token;
  const first = await send(token, method, path, body);
  if (first.status !== 202) return first.body ?? {};
  const id = String(first.body['request']);
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    const state = (await send(token, HttpMethod.GET, `/v1/connect/requests/${encodeURIComponent(id)}`)).body;
    if (state['status'] === 'approved') return (await send(token, method, path, body, id)).body ?? {};
    if (state['status'] !== 'pending') throw new Error(`The fan did not allow this (${String(state['status'])}).`);
  }
  throw new Error('Still waiting for you to tap Allow in the Football Fan app. Allow it there, then run the step again.');
}

export interface FootballFanEvent {
  id: string;
  at: string;
  postId: string;
  url: string;
  text: string | null;
  username: string | null;
  gift: { key: string; quantity: number; coins: number } | null;
}

export async function listEvents(auth: OAuth2PropertyValue, kind: 'posts' | 'comments' | 'gifts') {
  const res = await footballFanRequest(auth, HttpMethod.GET, `/v1/connect/events/${kind}`);
  return (res['items'] as FootballFanEvent[]) ?? [];
}

const short = (text: string | null, fallback: string) => {
  const s = (text ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return fallback;
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

export const postDropdown = (required: boolean) =>
  Property.Dropdown({
    auth: footballFanAuth,
    displayName: 'Post',
    description: 'One of your newest posts',
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) return { disabled: true, options: [], placeholder: 'Connect your account first' };
      const items = await listEvents(auth as OAuth2PropertyValue, 'posts');
      return {
        disabled: false,
        options: items.map((x) => ({ label: short(x.text, 'Post without a caption'), value: x.postId })),
      };
    },
  });

export const commentDropdown = (displayName: string, required: boolean) =>
  Property.Dropdown({
    auth: footballFanAuth,
    displayName,
    description: 'One of the newest comments on your posts',
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) return { disabled: true, options: [], placeholder: 'Connect your account first' };
      const items = await listEvents(auth as OAuth2PropertyValue, 'comments');
      return {
        disabled: false,
        options: items.map((x) => ({ label: `@${x.username ?? 'fan'}: ${short(x.text, '…')}`, value: x.id })),
      };
    },
  });
