import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import { PROSPER_SOCIAL_API, prosperSocialAuth } from '../auth';

export type ProsperSocialAuth = AppConnectionValueForAuthProperty<typeof prosperSocialAuth>;

export async function prosperRequest<T>({
	auth,
	method,
	path,
	body,
	query,
}: {
	auth: ProsperSocialAuth;
	method: HttpMethod;
	path: string;
	body?: Record<string, unknown>;
	query?: Record<string, string>;
}): Promise<T> {
	const response = await httpClient.sendRequest<T>({
		method,
		url: `${PROSPER_SOCIAL_API}${path}`,
		authentication: { type: AuthenticationType.BEARER_TOKEN, token: auth.secret_text },
		body,
		queryParams: query,
	});
	return response.body;
}

/** Removes empty optional fields so the API only receives what the user filled in. */
export function withoutEmpty(values: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

/** Prosper Social list endpoints return { data, page, limite, total }. */
export type ProsperList<T> = { data: T[]; page: number; limite: number; total?: number };
export type ProsperItem<T> = { data: T };

export function limitQuery(limit: number | undefined): Record<string, string> {
	const n = Math.min(Math.max(Math.floor(limit ?? 50), 1), 50);
	return { limite: String(n) };
}
