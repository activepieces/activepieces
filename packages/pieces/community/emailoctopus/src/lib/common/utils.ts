import { HttpError } from '@activepieces/pieces-common';

const builtInTextFields = ['FirstName', 'LastName'];

function toStringArray({
	value,
	propName,
}: {
	value: unknown[] | undefined;
	propName: string;
}): string[] {
	if (value === undefined) {
		return [];
	}
	if (!value.every((item): item is string => typeof item === 'string' && item !== '')) {
		throw new Error(`${propName} must be a list of non-empty strings.`);
	}
	return value;
}

function toTagChanges({
	tagsToAdd,
	tagsToRemove,
}: {
	tagsToAdd: string[];
	tagsToRemove: string[];
}): Record<string, boolean> | undefined {
	if (tagsToAdd.length === 0 && tagsToRemove.length === 0) {
		return undefined;
	}
	const overlap = tagsToAdd.filter((tag) => tagsToRemove.includes(tag));
	if (overlap.length > 0) {
		throw new Error(`Tags to Add and Tags to Remove both contain: ${overlap.join(', ')}.`);
	}
	return {
		...Object.fromEntries(tagsToAdd.map((tag) => [tag, true])),
		...Object.fromEntries(tagsToRemove.map((tag) => [tag, false])),
	};
}

function toFieldChanges({
	fields,
	fieldsToClear,
}: {
	fields: Record<string, unknown> | undefined;
	fieldsToClear: string[];
}): Record<string, unknown> | undefined {
	if (fields === undefined && fieldsToClear.length === 0) {
		return undefined;
	}
	const overlap = fieldsToClear.filter((tag) => fields !== undefined && tag in fields);
	if (overlap.length > 0) {
		throw new Error(`Fields and Fields to Clear both contain: ${overlap.join(', ')}.`);
	}
	return {
		...fields,
		...Object.fromEntries(
			fieldsToClear.map((tag) => [tag, builtInTextFields.includes(tag) ? '' : null]),
		),
	};
}

function filterWebhookEvents({
	body,
	type,
	filterKey,
	filterValue,
}: {
	body: unknown;
	type: string;
	filterKey: 'campaign_id' | 'list_id';
	filterValue: string | undefined;
}): Record<string, unknown>[] {
	const events: unknown[] = Array.isArray(body) ? body : [body];
	return events.filter(
		(event): event is Record<string, unknown> =>
			isRecord(event) &&
			event['type'] === type &&
			(!filterValue || event[filterKey] === filterValue),
	);
}

function loadErrorMessage({ error, items }: { error: unknown; items: string }): string {
	if (!(error instanceof HttpError)) {
		return `Could not load ${items}.`;
	}
	const { status, body } = error.response;
	if (status === 401 || status === 403) {
		return `Could not load ${items}. Check your connection.`;
	}
	if (status === 429) {
		return `Could not load ${items}: too many requests. Wait a few seconds and try again.`;
	}
	const detail = isRecord(body) ? body['detail'] : undefined;
	return typeof detail === 'string' && detail !== ''
		? `Could not load ${items}: ${detail}`
		: `Could not load ${items}.`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const emailOctopusUtils = {
	toStringArray,
	toTagChanges,
	toFieldChanges,
	filterWebhookEvents,
	loadErrorMessage,
};
