import {
  AuthenticationType,
  httpClient,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';

export const RUSH_API_URL = 'https://api.phoenix.so';

export type RushCredentials = { api_key: string; org: string };

export async function rushApiCall<T>({
  auth,
  method,
  path,
  body,
  queryParams,
}: {
  auth: RushCredentials;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  queryParams?: QueryParams;
}): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${RUSH_API_URL}/o/${encodeURIComponent(auth.org.trim())}${path}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: auth.api_key.trim(),
    },
    body,
    queryParams,
  });
  return response.body;
}

export type RushSession = {
  execution_id: string;
  org_id: string;
  status: string;
  error?: { code: string; message: string };
  recap?: { headline: string; points?: string[] };
  turn?: { id: string; status: string };
  completed_at?: string;
  created_at?: string;
  [key: string]: unknown;
};

export const FINISHED_STATUSES = [
  'completed',
  'needs_review',
  'failed',
  'cancelled',
  'expired',
  'paused',
  'input_required',
];

export function flattenSession(session: RushSession) {
  const { error, recap, turn, ...rest } = session;
  return {
    ...rest,
    finished: FINISHED_STATUSES.includes(session.status),
    error_code: error?.code,
    error_message: error?.message,
    recap_headline: recap?.headline,
    recap_points: recap?.points,
    turn_id: turn?.id,
    turn_status: turn?.status,
  };
}
