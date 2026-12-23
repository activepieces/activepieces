import { Client } from '@hubspot/api-client';
import { HubspotAuthValue } from '../auth';
import { createHubspotClient } from './client';

async function sendListsRequest<T>({
	client,
	method,
	path,
	qs,
	body,
	waitOnRateLimit = true,
}: {
	client: Client;
	method: 'GET' | 'POST' | 'PUT';
	path: string;
	qs?: Record<string, string>;
	body?: unknown;
	waitOnRateLimit?: boolean;
}): Promise<{ status: number; body: T | undefined; text: string }> {
	for (let attempt = 1; ; attempt += 1) {
		const response = await client.apiRequest({ method, path, qs, body });
		const text = await response.text();
		const parsed = parseJson<T>({ text });
		const delay = retryDelayMs({ method, status: response.status, body: parsed, attempt, waitOnRateLimit });
		if (delay === undefined) {
			return { status: response.status, body: parsed, text };
		}
		await new Promise((resolve) => setTimeout(resolve, delay));
	}
}

function retryDelayMs({
	method,
	status,
	body,
	attempt,
	waitOnRateLimit,
}: {
	method: 'GET' | 'POST' | 'PUT';
	status: number;
	body: unknown;
	attempt: number;
	waitOnRateLimit: boolean;
}): number | undefined {
	if (attempt >= RETRY_POLICY.maxAttempts) {
		return undefined;
	}
	if (status >= 500 && status <= 599 && method !== 'PUT') {
		return RETRY_POLICY.serverErrorMs * attempt;
	}
	if (status !== 429 || !waitOnRateLimit || typeof body !== 'object' || body === null) {
		return undefined;
	}
	if ('policyName' in body && body.policyName === 'TEN_SECONDLY_ROLLING') {
		return RETRY_POLICY.tenSecondlyLimitMs * attempt;
	}
	if ('message' in body && body.message === 'You have reached your secondly limit.') {
		return RETRY_POLICY.secondlyLimitMs * attempt;
	}
	return undefined;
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

function hubspotError({
	status,
	body,
	text,
	doing,
}: {
	status: number;
	body: unknown;
	text: string;
	doing: string;
}): Error {
	const message =
		typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string'
			? body.message
			: text.trim().slice(0, ERROR_TEXT_MAX_LENGTH) || 'no response body';
	return new Error(`HubSpot answered ${status} while ${doing}: ${message}`);
}

async function resolveListId({ client, listId }: { client: Client; listId: unknown }): Promise<string> {
	if (typeof listId === 'number') {
		return mapLegacyListId({ client, legacyListId: listId });
	}
	const text = typeof listId === 'string' ? listId.trim() : '';
	const id = text.startsWith(LIST_OPTION_PREFIX) ? text.slice(LIST_OPTION_PREFIX.length).trim() : text;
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
	throw hubspotError({ status: response.status, body: response.body, text: response.text, doing: `looking up saved list id ${legacyListId}` });
}

async function getStaticContactList({
	client,
	listId,
	savedListId,
}: {
	client: Client;
	listId: string;
	savedListId: unknown;
}): Promise<void> {
	const response = await sendListsRequest<{ list?: { objectTypeId?: unknown; processingType?: unknown } }>({
		client,
		method: 'GET',
		path: `${LISTS_API_PATH}/${encodeURIComponent(listId)}`,
	});
	if (response.status === 404) {
		const saved = typeof savedListId === 'number' ? ` (mapped from the old v1 list id ${savedListId} saved in this step)` : '';
		throw new Error(
			`HubSpot list '${listId}'${saved} was not found. Pick a list in the Contact List field, or pass the current id of an existing HubSpot contact list as text.`,
		);
	}
	if (!isSuccess(response)) {
		throw hubspotError({ status: response.status, body: response.body, text: response.text, doing: `reading list '${listId}'` });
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
		throw hubspotError({ status: response.status, body: response.body, text: response.text, doing: 'looking up the contact by email' });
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
		throw hubspotError({ status: response.status, body: response.body, text: response.text, doing: `updating the members of list '${listId}'` });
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
	await getStaticContactList({ client, listId: resolvedListId, savedListId: listId });
	const contactId = await findContactIdByEmail({ client, email });
	return { client, listId: resolvedListId, contactId };
}

function toListOptionValue({ listId }: { listId: string | number }): string {
	return `${LIST_OPTION_PREFIX}${listId}`;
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

const LIST_OPTION_PREFIX = 'list:';

const ERROR_TEXT_MAX_LENGTH = 500;

const RETRY_POLICY = { maxAttempts: 3, serverErrorMs: 200, tenSecondlyLimitMs: 10_000, secondlyLimitMs: 1_000 };

type MembershipOperation = 'add' | 'remove';

type MembershipsUpdateResponse = {
	recordsIdsAdded: string[];
	recordIdsRemoved: string[];
	recordIdsMissing: string[];
};

export const LISTS_API_PATH = '/crm/lists/2026-09';

export const LISTS_SEARCH_LIMITS = { pageSize: 100, maxPages: 100, timeBudgetMs: 45_000 };

export const contactListMemberships = {
	prepare,
	updateMemberships,
	toLegacyMembershipOutput,
	toListOptionValue,
	sendListsRequest,
	hubspotError,
	isSuccess,
	isContactList: ({ objectTypeId }: { objectTypeId?: unknown }) => objectTypeId === CONTACT_OBJECT_TYPE_ID,
	contactObjectTypeId: CONTACT_OBJECT_TYPE_ID,
};
