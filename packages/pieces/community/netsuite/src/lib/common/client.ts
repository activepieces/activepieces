import {
  httpClient,
  HttpError,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';
import { createOAuthHeader } from './oauth';

const PAGE_SIZE = 1000;

interface NetSuiteAuth {
  accountId: string;
  consumerKey: string;
  consumerSecret: string;
  tokenId: string;
  tokenSecret: string;
}

interface MakeRequestParams {
  method: HttpMethod;
  url: string;
  queryParams?: QueryParams;
  body?: unknown;
}

interface PaginatedResponse<T> {
  items?: T[];
  hasMore?: boolean;
}

export class NetSuiteClient {
  private auth: NetSuiteAuth;

  constructor(auth: NetSuiteAuth) {
    this.auth = auth;
  }

  get baseUrl(): string {
    return `https://${netsuiteHosts.suiteTalk({ accountId: this.auth.accountId })}`;
  }

  async makeRequest<T>({
    method,
    url,
    queryParams,
    body,
  }: MakeRequestParams): Promise<T> {
    const authHeader = createOAuthHeader(
      this.auth.accountId,
      this.auth.consumerKey,
      this.auth.consumerSecret,
      this.auth.tokenId,
      this.auth.tokenSecret,
      url,
      method,
      queryParams
    );

    const response = await httpClient.sendRequest({
      method,
      url,
      headers: {
        Authorization: authHeader,
        prefer: 'transient',
        Cookie: 'NS_ROUTING_VERSION=LAGGING',
      },
      queryParams,
      body,
    });

    return response.body;
  }

  // paginate results: https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_156414087576.html
  async makePaginatedRequest<T>({
    method,
    url,
    body,
  }: Omit<MakeRequestParams, 'queryParams'>): Promise<T[]> {
    const results: T[] = [];
    let pageOffset = 0;
    let hasMore = true;

    while (hasMore) {
      const queryParams = {
        limit: String(PAGE_SIZE),
        offset: String(pageOffset),
      };

      const response = await this.makeRequest<PaginatedResponse<T>>({
        method,
        url,
        queryParams,
        body,
      });

      results.push(...(response.items || []));
      hasMore = response.hasMore ?? false;
      pageOffset += PAGE_SIZE;
    }

    return results;
  }
}

export const netsuiteHosts = { suiteTalk, ownHost };

export const netsuiteErrors = { datasetsMessage };

function suiteTalk({ accountId }: { accountId: string }): string {
  return `${hostAccount({ accountId })}.suitetalk.api.netsuite.com`;
}

function ownHost({
  hostname,
  accountId,
}: {
  hostname: string;
  accountId: string;
}): string | null {
  const [label, ...service] = hostname.toLowerCase().split('.');
  const account = hostAccount({ accountId });
  const isOwn =
    hostAccount({ accountId: label }) === account &&
    service.length > 2 &&
    service.slice(-2).join('.') === 'netsuite.com';
  return isOwn ? [account, ...service].join('.') : null;
}

function hostAccount({ accountId }: { accountId: string }): string {
  return accountId.trim().toLowerCase().replace(/_/g, '-');
}

function datasetsMessage({ error }: { error: unknown }): string {
  if (!(error instanceof HttpError)) {
    return 'Could not load datasets. Try again.';
  }
  const { status, body } = error.response;
  switch (status) {
    case 401:
      return 'NetSuite did not accept the sign-in. Check your connection.';
    case 403:
      return "NetSuite refused access. Check that the connection's role has the SuiteAnalytics Workbook permission.";
    case 429:
      return 'NetSuite is handling too many requests. Wait a moment and try again.';
    default: {
      const detail = errorDetail(body);
      return detail === null
        ? 'Could not load datasets. Try again.'
        : `Could not load datasets: ${detail}`;
    }
  }
}

function errorDetail(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('o:errorDetails' in body)) {
    return null;
  }
  const details = body['o:errorDetails'];
  const first: unknown = Array.isArray(details) ? details[0] : null;
  if (typeof first !== 'object' || first === null || !('detail' in first)) {
    return null;
  }
  return typeof first.detail === 'string' && first.detail !== '' ? first.detail : null;
}
