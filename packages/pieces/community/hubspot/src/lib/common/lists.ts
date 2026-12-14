import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';

const LISTS_API = 'https://api.hubapi.com/crm/v3/lists';

/**
 * Flows saved before the v3 migration store the legacy (v1) numeric list id,
 * while the dropdown now stores the v3 list id as a string. Legacy ids are
 * different numbers, so translate them through the id-mapping endpoint.
 */
export async function resolveListId(accessToken: string, listId: string | number): Promise<string> {
	if (typeof listId !== 'number') {
		return listId;
	}
	const response = await httpClient.sendRequest<{ listId: string; legacyListId: string }>({
		method: HttpMethod.GET,
		url: `${LISTS_API}/idmapping`,
		queryParams: { legacyListId: listId.toString() },
		authentication: { type: AuthenticationType.BEARER_TOKEN, token: accessToken },
	});
	return response.body.listId;
}

export async function updateListMemberships(
	accessToken: string,
	listId: string,
	operation: 'add' | 'remove',
	recordIds: string[],
): Promise<{ recordsIdsAdded?: string[]; recordIdsRemoved?: string[]; recordIdsMissing?: string[] }> {
	const response = await httpClient.sendRequest({
		method: HttpMethod.PUT,
		url: `${LISTS_API}/${listId}/memberships/${operation}`,
		body: recordIds,
		authentication: { type: AuthenticationType.BEARER_TOKEN, token: accessToken },
	});
	return response.body ?? {};
}
