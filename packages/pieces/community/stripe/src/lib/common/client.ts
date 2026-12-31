import {
  HttpHeaders,
  HttpMethod,
  httpClient,
  QueryParams,
} from '@activepieces/pieces-common';
import { Stripe } from 'stripe';
import type { StripeAuthValue } from './types';

function baseUrl(): string {
  return 'https://api.stripe.com/v1';
}

function authHeaders({
  auth,
}: {
  auth: StripeAuthValue;
}): Record<string, string> {
  return { Authorization: `Bearer ${auth.secret_text}` };
}

async function request<T>({
  auth,
  method,
  path,
  headers,
  query,
  body,
}: RequestParams & { auth: StripeAuthValue }): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${baseUrl()}${path}`,
    headers: { ...authHeaders({ auth }), ...headers },
    queryParams: query,
    body,
  });
  return response.body;
}

function create({ auth }: { auth: StripeAuthValue }): Stripe {
  return new Stripe(auth.secret_text, {
    apiVersion: '2025-05-28.basil',
  });
}

export const stripeClient = { baseUrl, authHeaders, request, create };

type RequestParams = {
  method: HttpMethod;
  path: string;
  headers?: HttpHeaders;
  query?: QueryParams;
  body?: unknown;
};
