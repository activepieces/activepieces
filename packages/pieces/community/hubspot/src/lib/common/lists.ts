import { AuthenticationType, httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

function httpStatus(error: unknown): number | undefined {
	return error instanceof HttpError ? error.response.status : undefined;
}

async function mapLegacyListId({
	accessToken,
	legacyListId,
}: {
	accessToken: string;
	legacyListId: string;
}): Promise<string | undefined> {
	try {
		const response = await httpClient.sendRequest<{ listId?: string; legacyListId?: string }>({
			method: HttpMethod.GET,
			url: `${LISTS_API_BASE}/idmapping`,
			queryParams: { legacyListId },
			headers: { Accept: 'application/json' },
			authentication: { type: AuthenticationType.BEARER_TOKEN, token: accessToken },
		});
		const mapped = response.body?.listId;
		return mapped === undefined || mapped === null || mapped === '' ? undefined : String(mapped);
	} catch (error) {
		if (httpStatus(error) === 404 || httpStatus(error) === 400) {
			return undefined;
		}
		throw error;
	}
}

async function putMemberships({
	accessToken,
	listId,
	operation,
	recordIds,
}: {
	accessToken: string;
	listId: string;
	operation: MembershipOperation;
	recordIds: string[];
}): Promise<MembershipsUpdateResponse> {
	const response = await httpClient.sendRequest<Partial<MembershipsUpdateResponse> | null>({
		method: HttpMethod.PUT,
		url: `${LISTS_API_BASE}/${encodeURIComponent(listId)}/memberships/${operation}`,
		body: recordIds,
		headers: { Accept: 'application/json' },
		authentication: { type: AuthenticationType.BEARER_TOKEN, token: accessToken },
	});
	return {
		recordsIdsAdded: (response.body?.recordsIdsAdded ?? []).map(String),
		recordIdsRemoved: (response.body?.recordIdsRemoved ?? []).map(String),
		recordIdsMissing: (response.body?.recordIdsMissing ?? []).map(String),
	};
}

async function updateContactListMemberships({
	accessToken,
	listId,
	operation,
	recordIds,
}: {
	accessToken: string;
	listId: string | number;
	operation: MembershipOperation;
	recordIds: string[];
}): Promise<{ listId: string; result: MembershipsUpdateResponse }> {
	const rawListId = String(listId).trim();
	if (rawListId === '') {
		throw new Error('A HubSpot list ID is required.');
	}
	if (typeof listId === 'number') {
		const mapped = await mapLegacyListId({ accessToken, legacyListId: rawListId });
		const resolvedListId = mapped ?? rawListId;
		const result = await putMemberships({ accessToken, listId: resolvedListId, operation, recordIds });
		return { listId: resolvedListId, result };
	}
	try {
		const result = await putMemberships({ accessToken, listId: rawListId, operation, recordIds });
		return { listId: rawListId, result };
	} catch (error) {
		if (httpStatus(error) !== 404) {
			throw error;
		}
		const mapped = await mapLegacyListId({ accessToken, legacyListId: rawListId });
		if (mapped === undefined || mapped === rawListId) {
			throw new Error(`HubSpot list '${rawListId}' was not found. Pick the list again from the dropdown.`);
		}
		const result = await putMemberships({ accessToken, listId: mapped, operation, recordIds });
		return { listId: mapped, result };
	}
}

async function findContactIdByEmail({
	accessToken,
	email,
}: {
	accessToken: string;
	email: string;
}): Promise<string | undefined> {
	try {
		const response = await httpClient.sendRequest<{ id?: string }>({
			method: HttpMethod.GET,
			url: `https://api.hubapi.com/crm/v3/objects/contacts/${encodeURIComponent(email.trim())}`,
			queryParams: { idProperty: 'email' },
			headers: { Accept: 'application/json' },
			authentication: { type: AuthenticationType.BEARER_TOKEN, token: accessToken },
		});
		const id = response.body?.id;
		return id === undefined || id === null || id === '' ? undefined : String(id);
	} catch (error) {
		if (httpStatus(error) === 404) {
			return undefined;
		}
		throw error;
	}
}

function toVid(id: string): number {
	return Number(id);
}

function toLegacyMembershipOutput({
	listId,
	requestedIds,
	changedIds,
	result,
}: {
	listId: string;
	requestedIds: string[];
	changedIds: string[];
	result: MembershipsUpdateResponse;
}) {
	const changed = new Set(changedIds);
	const missing = new Set(result.recordIdsMissing);
	return {
		listId,
		updated: changedIds.map(toVid),
		discarded: requestedIds.filter((id) => !changed.has(id) && !missing.has(id)).map(toVid),
		invalidVids: result.recordIdsMissing.map(toVid),
		invalidEmails: [],
		recordsIdsAdded: result.recordsIdsAdded,
		recordIdsRemoved: result.recordIdsRemoved,
		recordIdsMissing: result.recordIdsMissing,
	};
}

type MembershipOperation = 'add' | 'remove';

type MembershipsUpdateResponse = {
	recordsIdsAdded: string[];
	recordIdsRemoved: string[];
	recordIdsMissing: string[];
};

export const LISTS_API_BASE = 'https://api.hubapi.com/crm/lists/2026-09';

export const contactListMemberships = {
	findContactIdByEmail,
	updateContactListMemberships,
	toLegacyMembershipOutput,
};
