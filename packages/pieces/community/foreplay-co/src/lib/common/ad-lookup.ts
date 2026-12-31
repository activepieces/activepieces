import { ForeplayApiError, ForeplayAuthInput, foreplayClient, ForeplayQuery, ForeplayResponse } from './client';
import { foreplayMappers } from './mappers';

async function fetchAd({ auth, id }: { auth: ForeplayAuthInput; id: string }): Promise<ForeplayResponse> {
  const byPath = await lookup({ auth, path: `/api/ad/${foreplayClient.pathId(id)}` });
  if (byPath.found !== null) return byPath.found;
  const byQuery = await lookup({ auth, path: '/api/ad', query: { ad_id: id } });
  if (byQuery.found !== null) return byQuery.found;
  throw byPath.notFoundError ?? new Error(foreplayMappers.notFoundMessage);
}

async function lookup({ auth, path, query }: { auth: ForeplayAuthInput; path: string; query?: ForeplayQuery }): Promise<AdLookup> {
  try {
    const response = await foreplayClient.request({ auth, path, query });
    return { found: hasAd(response) ? response : null, notFoundError: null };
  } catch (error) {
    if (error instanceof ForeplayApiError && error.status === 404) return { found: null, notFoundError: error };
    throw error;
  }
}

function hasAd(response: ForeplayResponse): boolean {
  const data = foreplayMappers.dataOf(response.body);
  return foreplayClient.isRecord(Array.isArray(data) ? data[0] : data);
}

type AdLookup = { found: ForeplayResponse | null; notFoundError: ForeplayApiError | null };

const foreplayAdLookup = { fetchAd };

export { foreplayAdLookup };
