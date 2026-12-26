import {
  AuthenticationType,
  httpClient,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';

async function request<T>({
  apiKey,
  method,
  path,
  body,
  queryParams,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  queryParams?: QueryParams;
}): Promise<T> {
  const response = await httpClient.sendRequest<PolarRankEnvelope<T>>({
    method,
    url: `${POLAR_RANK_BASE_URL}${path}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: apiKey,
    },
    body,
    queryParams,
  });
  if (!response.body.ok) {
    throw new Error(response.body.error ?? 'Polar Rank request failed.');
  }
  return response.body.data;
}

async function whoami({ apiKey }: { apiKey: string }): Promise<PolarRankAccount> {
  return request<PolarRankAccount>({ apiKey, method: HttpMethod.GET, path: '/whoami' });
}

async function listSites({ apiKey }: { apiKey: string }): Promise<PolarRankSite[]> {
  const data = await request<{ sites: PolarRankSite[] }>({
    apiKey,
    method: HttpMethod.GET,
    path: '/sites',
  });
  return data.sites;
}

async function listArticles({
  apiKey,
  siteId,
  status,
}: {
  apiKey: string;
  siteId: string;
  status?: string;
}): Promise<PolarRankArticle[]> {
  const data = await request<{ articles: PolarRankArticle[] }>({
    apiKey,
    method: HttpMethod.GET,
    path: `/sites/${encodeURIComponent(siteId)}/articles`,
    queryParams: status ? { status } : undefined,
  });
  return data.articles;
}

export const polarRankApi = {
  request,
  whoami,
  listSites,
  listArticles,
};

export const POLAR_RANK_BASE_URL = 'https://polarrank.ai/api/v1';

type PolarRankEnvelope<T> =
  | { ok: true; data: T; error?: undefined }
  | { ok: false; data?: undefined; error?: string };

export type PolarRankAccount = {
  workspace?: { id?: string; name?: string };
  plan?: { id?: string; name?: string; articles_per_month?: number };
  articles_left?: number;
};

export type PolarRankSite = {
  id: string;
  name: string;
  url: string;
};

export type PolarRankArticle = {
  id: string;
  site_id: string;
  keyword: string | null;
  title: string | null;
  slug: string | null;
  status: string;
  progress: string | null;
  error: string | null;
  meta_title: string | null;
  meta_description: string | null;
  cover_image_url: string | null;
  scheduled_for: string | null;
  published_at: string | null;
  created_at: string;
  word_count?: number | null;
  tags?: string[];
  content_markdown?: string;
  content_html?: string;
};
