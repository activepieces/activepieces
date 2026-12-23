import { Client } from '@hubspot/api-client';
import { HubspotAuthValue } from '../auth';
import { createHubspotClient } from './client';

async function sendListsRequest<T>({
	client,
	method,
	path,
	qs,
	body,
}: {
	client: Client;
	method: 'GET' | 'POST' | 'PUT';
	path: string;
	qs?: Record<string, string>;
	body?: unknown;
}): Promise<{ status: number; body: T | undefined }> {
	const response = await client.apiRequest({ method, path, qs, body });
	const text = await response.text();
	return { status: response.status, body: parseJson<T>({ text }) };
}

function parseJson<T>({ text }: { text: string }): T | undefined {
	if (text.trim() === '') {
		return undefined;
	}
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function isSuccess({ status }: { status: number }): boolean {
	return status >= 200 && status < 300;
}

function hubspotError({ status, body, doing }: { status: number; body: unknown; doing: string }): Error {
	const message =
		typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string'
			? body.message
			: JSON.stringify(body ?? null);
	return new Error(`HubSpot answered ${status} while ${doing}: ${message}`);
}

async function resolveListId({ client, listId }: { client: Client; listId: unknown }): Promise<string> {
	if (typeof listId === 'number') {
		const mapped = await mapLegacyListId({ client, legacyListId: listId });
		if (mapped !== String(listId) && (await listExists({ client, listId: String(listId) }))) {
			throw new Error(
				`The list id ${listId} saved in this step is an old (v1) HubSpot list id and also the id of a different current list. Pick the list again in the Contact List field, or pass a current list id as text.`,
			);
		}
		return mapped;
	}
	const id = typeof listId === 'string' ? listId.trim() : '';
	if (id === '') {
		throw new Error('A HubSpot contact list is required.');
	}
	return id;
}

async function mapLegacyListId({ client, legacyListId }: { client: Client; legacyListId: number }): Promise<string> {
	const response = await sendListsRequest<{ listId?: unknown }>({
		client,
		method: 'GET',
		path: `${LISTS_API_PATH}/idmapping`,
		qs: { legacyListId: String(legacyListId) },
	});
	const mapped = response.body?.listId;
	if (isSuccess(response) && (typeof mapped === 'string' || typeof mapped === 'number') && String(mapped) !== '') {
		return String(mapped);
	}
	if (response.status === 404 || response.status === 400 || isSuccess(response)) {
		throw new Error(
			`HubSpot has no current list for the old (v1) list id ${legacyListId} saved in this step. Pick the list again in the Contact List field, or pass a current list id as text.`,
		);
	}
	throw hubspotError({ status: response.status, body: response.body, doing: `looking up saved list id ${legacyListId}` });
}

async function listExists({ client, listId }: { client: Client; listId: string }): Promise<boolean> {
	const response = await sendListsRequest<unknown>({
		client,
		method: 'GET',
		path: `${LISTS_API_PATH}/${encodeURIComponent(listId)}`,
	});
	if (response.status === 404) {
		return false;
	}
	if (!isSuccess(response)) {
		throw hubspotError({ status: response.status, body: response.body, doing: `reading list '${listId}'` });
	}
	return true;
}

async function getStaticContactList({ client, listId }: { client: Client; listId: string }): Promise<void> {
	const response = await sendListsRequest<{ list?: { objectTypeId?: unknown; processingType?: unknown } }>({
		client,
		method: 'GET',
		path: `${LISTS_API_PATH}/${encodeURIComponent(listId)}`,
	});
	if (response.status === 404) {
		throw new Error(
			`HubSpot list '${listId}' was not found. Pick the list again in the Contact List field, or use a list id from List Lists.`,
		);
	}
	if (!isSuccess(response)) {
		throw hubspotError({ status: response.status, body: response.body, doing: `reading list '${listId}'` });
	}
	const list = response.body?.list;
	if (list?.objectTypeId !== CONTACT_OBJECT_TYPE_ID) {
		throw new Error(`HubSpot list '${listId}' is not a contact list, so contacts cannot be added to or removed from it.`);
	}
	if (list.processingType === 'DYNAMIC') {
		throw new Error(
			`HubSpot list '${listId}' is an active list, which HubSpot fills from its filters. Only static lists accept added or removed contacts.`,
		);
	}
}

async function findContactIdByEmail({ client, email }: { client: Client; email: unknown }): Promise<string | undefined> {
	const trimmed = typeof email === 'string' ? email.trim() : '';
	if (trimmed === '') {
		throw new Error('A contact email is required.');
	}
	const response = await sendListsRequest<{ id?: unknown }>({
		client,
		method: 'GET',
		path: `/crm/v3/objects/contacts/${encodeURIComponent(trimmed)}`,
		qs: { idProperty: 'email' },
	});
	if (response.status === 404) {
		return undefined;
	}
	if (!isSuccess(response)) {
		throw hubspotError({ status: response.status, body: response.body, doing: 'looking up the contact by email' });
	}
	const id = response.body?.id;
	return (typeof id === 'string' || typeof id === 'number') && String(id) !== '' ? String(id) : undefined;
}

async function updateMemberships({
	client,
	listId,
	operation,
	recordIds,
}: {
	client: Client;
	listId: string;
	operation: MembershipOperation;
	recordIds: string[];
}): Promise<MembershipsUpdateResponse> {
	const response = await sendListsRequest<Partial<Record<keyof MembershipsUpdateResponse, unknown>>>({
		client,
		method: 'PUT',
		path: `${LISTS_API_PATH}/${encodeURIComponent(listId)}/memberships/${operation}`,
		body: recordIds,
	});
	if (!isSuccess(response)) {
		throw hubspotError({ status: response.status, body: response.body, doing: `updating the members of list '${listId}'` });
	}
	return {
		recordsIdsAdded: idList(response.body?.recordsIdsAdded),
		recordIdsRemoved: idList(response.body?.recordIdsRemoved),
		recordIdsMissing: idList(response.body?.recordIdsMissing),
	};
}

function idList(value: unknown): string[] {
	return Array.isArray(value) ? value.map(String) : [];
}

async function prepare({ auth, listId, email }: { auth: HubspotAuthValue; listId: unknown; email: unknown }) {
	const client = createHubspotClient(auth);
	const resolvedListId = await resolveListId({ client, listId });
	await getStaticContactList({ client, listId: resolvedListId });
	const contactId = await findContactIdByEmail({ client, email });
	return { client, listId: resolvedListId, contactId };
}

function toLegacyMembershipOutput({
	listId,
	requestedIds,
	changedIds,
	result,
	invalidEmails,
}: {
	listId: string;
	requestedIds: string[];
	changedIds: string[];
	result: MembershipsUpdateResponse;
	invalidEmails: string[];
}) {
	const changed = new Set(changedIds);
	const missing = new Set(result.recordIdsMissing);
	return {
		listId,
		updated: changedIds.map(Number),
		discarded: requestedIds.filter((id) => !changed.has(id) && !missing.has(id)).map(Number),
		invalidVids: result.recordIdsMissing.map(Number),
		invalidEmails,
		recordsIdsAdded: result.recordsIdsAdded,
		recordIdsRemoved: result.recordIdsRemoved,
		recordIdsMissing: result.recordIdsMissing,
	};
}

const CONTACT_OBJECT_TYPE_ID = '0-1';

type MembershipOperation = 'add' | 'remove';

type MembershipsUpdateResponse = {
	recordsIdsAdded: string[];
	recordIdsRemoved: string[];
	recordIdsMissing: string[];
};

export const LISTS_API_PATH = '/crm/lists/2026-09';

export const LISTS_SEARCH_LIMITS = { pageSize: 100, maxPages: 100 };

export const contactListMemberships = {
	prepare,
	updateMemberships,
	toLegacyMembershipOutput,
	sendListsRequest,
	hubspotError,
};
