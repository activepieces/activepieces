import {
	httpClient,
	HttpMessageBody,
	HttpMethod,
	HttpRequest,
	QueryParams,
} from '@activepieces/pieces-common';

export type HeygenApiCallParams = {
	apiKey: string;
	method: HttpMethod;
	resourceUri: string;
	query?: Record<string, string | number | string[] | undefined>;
	body?: unknown;
	apiVersion: 'v1' | 'v2' | 'v3';
};

export const BASE_URL_V1 = 'https://api.heygen.com/v1';
export const BASE_URL_V2 = 'https://api.heygen.com/v2';
export const BASE_URL_V3 = 'https://api.heygen.com/v3';

const BASE_URLS: Record<HeygenApiCallParams['apiVersion'], string> = {
	v1: BASE_URL_V1,
	v2: BASE_URL_V2,
	v3: BASE_URL_V3,
};

export async function heygenApiCall<T extends HttpMessageBody>({
	apiKey,
	method,
	resourceUri,
	query,
	body,
	apiVersion,
}: HeygenApiCallParams): Promise<T> {
	const qs: QueryParams = {};

	if (query) {
		for (const [key, value] of Object.entries(query)) {
			if (value !== null && value !== undefined) {
				qs[key] = String(value);
			}
		}
	}

	const url = BASE_URLS[apiVersion] + resourceUri;

	const request: HttpRequest = {
		method,
		url,
		headers: {
			'X-Api-Key': apiKey,
		},
		queryParams: qs,
		body,
	};

	const response = await httpClient.sendRequest<T>(request);
	return response.body;
}

export async function heygenListAll<T>({
	apiKey,
	resourceUri,
	query,
	maxPages,
}: HeygenListAllParams): Promise<{ items: T[]; hasMore: boolean }> {
	const items: T[] = [];
	let token: string | undefined;
	let pageCount = 0;

	do {
		const page: HeygenPage<T> = await heygenApiCall<HeygenPage<T>>({
			apiKey,
			method: HttpMethod.GET,
			resourceUri,
			query: { ...query, token },
			apiVersion: 'v3',
		});
		items.push(...page.data);
		token = page.has_more === false ? undefined : page.next_token || undefined;
		pageCount += 1;
	} while (token !== undefined && pageCount < maxPages);

	return { items, hasMore: token !== undefined };
}

type HeygenListAllParams = {
	apiKey: string;
	resourceUri: string;
	query?: HeygenApiCallParams['query'];
	maxPages: number;
};

type HeygenPage<T> = {
	data: T[];
	has_more?: boolean;
	next_token?: string | null;
};
