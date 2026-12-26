import { httpClient, HttpMethod } from '@activepieces/pieces-common';

async function list({ token, path, limit, offset }: ListParams): Promise<unknown> {
  if (!offset || offset < 0) {
    return fetchPage({ token, path, limit });
  }
  return skipThenFetch({ token, path, limit, remaining: offset });
}

async function skipThenFetch({ token, path, limit, remaining, pageToken }: SkipParams): Promise<ListPage> {
  const page = await fetchPage({ token, path, limit: remaining, pageToken });
  const skipped = page.items?.length ?? 0;
  if (!page.next_page || skipped === 0) {
    return { ...page, items: [], next_page: null };
  }
  if (skipped < remaining) {
    return skipThenFetch({ token, path, limit, remaining: remaining - skipped, pageToken: page.next_page });
  }
  return fetchPage({ token, path, limit, pageToken: page.next_page });
}

async function fetchPage({ token, path, limit, pageToken }: PageParams): Promise<ListPage> {
  const response = await httpClient.sendRequest<ListPage>({
    method: HttpMethod.GET,
    url: `https://api.zoo.dev${path}`,
    headers: {
      Authorization: `Bearer ${token}`,
    },
    queryParams: {
      ...(limit ? { limit: limit.toString() } : {}),
      ...(pageToken ? { page_token: pageToken } : {}),
    },
  });
  return response.body;
}

export const zooList = { list };

type ListParams = {
  token: string;
  path: string;
  limit?: number;
  offset?: number;
};

type PageParams = {
  token: string;
  path: string;
  limit?: number;
  pageToken?: string;
};

type SkipParams = PageParams & {
  remaining: number;
};

type ListPage = {
  items?: unknown[];
  next_page?: string | null;
};
