import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const ARL_API = 'https://arlcoin.io/api/v1';

export async function arlGet<T>(path: string): Promise<T> {
	const res = await httpClient.sendRequest<T>({ method: HttpMethod.GET, url: `${ARL_API}${path}` });
	return res.body;
}

export async function arlPost<T>(path: string, body: Record<string, unknown>): Promise<T> {
	const res = await httpClient.sendRequest<T>({ method: HttpMethod.POST, url: `${ARL_API}${path}`, body });
	return res.body;
}

export const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
export const AGENT_ID = /^[0-9]{1,78}$/;
