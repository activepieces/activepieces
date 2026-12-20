import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const HELMATE_BASE = 'https://app.helmate.ai';

export async function helmateRequest<T>(params: {
	apiKey: string;
	method: HttpMethod;
	path: string;
	query?: Record<string, string | number | undefined>;
	body?: unknown;
}): Promise<T> {
	const res = await httpClient.sendRequest<T>({
		method: params.method,
		url: `${HELMATE_BASE}${params.path}`,
		headers: {
			Authorization: `Bearer ${params.apiKey}`,
			Accept: 'application/json',
			'Content-Type': 'application/json',
		},
		queryParams: Object.fromEntries(
			Object.entries(params.query ?? {})
				.filter(([, v]) => v !== undefined && v !== '')
				.map(([k, v]) => [k, String(v)]),
		),
		body: params.body,
	});
	return res.body;
}
