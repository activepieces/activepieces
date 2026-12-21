import { isNil, Store } from '@activepieces/pieces-framework';
import { Client, PageCollection } from '@microsoft/microsoft-graph-client';
import { Message } from '@microsoft/microsoft-graph-types';

const POLL_CURSOR_KEY = 'pollCursor';
const LEGACY_LAST_POLL_KEY = 'lastPoll';
const PAGE_SIZE = 50;
const FUTURE_SKEW_MS = 60 * 60 * 1000;
const MAX_PAGES = 20;

function messageEpoch({ message, timeField }: { message: Message; timeField: MailTimeField }): number {
	const value = message[timeField];
	return isNil(value) ? NaN : Date.parse(value);
}

function isUnseen({
	epoch,
	messageId,
	cursor,
}: {
	epoch: number;
	messageId: string;
	cursor: MailPollCursor;
}): boolean {
	if (epoch !== cursor.epochMilliSeconds) {
		return epoch > cursor.epochMilliSeconds;
	}
	return !isNil(cursor.seenMessageIds) && !cursor.seenMessageIds.includes(messageId);
}

function advanceCursor({
	cursor,
	messages,
	timeField,
}: {
	cursor: MailPollCursor;
	messages: Message[];
	timeField: MailTimeField;
}): MailPollCursor {
	const epochMilliSeconds = messages.reduce(
		(latest, message) => Math.max(latest, messageEpoch({ message, timeField })),
		cursor.epochMilliSeconds,
	);
	const seenAtLatest = messages
		.filter((message) => messageEpoch({ message, timeField }) === epochMilliSeconds)
		.flatMap((message) => (isNil(message.id) ? [] : [message.id]));
	if (epochMilliSeconds === cursor.epochMilliSeconds && isNil(cursor.seenMessageIds)) {
		return cursor;
	}
	const carriedOver =
		epochMilliSeconds === cursor.epochMilliSeconds ? cursor.seenMessageIds ?? [] : [];
	return {
		epochMilliSeconds,
		seenMessageIds: [...new Set([...seenAtLatest, ...carriedOver])],
	};
}

async function hasCursor(store: Store): Promise<boolean> {
	const [cursor, legacyLastPoll] = await Promise.all([
		store.get<MailPollCursor>(POLL_CURSOR_KEY),
		store.get<number>(LEGACY_LAST_POLL_KEY),
	]);
	return !isNil(cursor) || !isNil(legacyLastPoll);
}

async function startCursor({
	store,
	isRepublish,
}: {
	store: Store;
	isRepublish?: boolean;
}): Promise<void> {
	if (isRepublish && (await hasCursor(store))) {
		return;
	}
	await store.put<MailPollCursor>(POLL_CURSOR_KEY, {
		epochMilliSeconds: Date.now(),
		seenMessageIds: [],
	});
}

async function readCursor(store: Store): Promise<MailPollCursor> {
	const cursor = await store.get<MailPollCursor>(POLL_CURSOR_KEY);
	if (!isNil(cursor)) {
		return cursor;
	}
	const legacyLastPoll = await store.get<number>(LEGACY_LAST_POLL_KEY);
	if (isNil(legacyLastPoll)) {
		throw new Error("lastPoll doesn't exist in the store.");
	}
	return { epochMilliSeconds: legacyLastPoll, seenMessageIds: null };
}

async function saveCursor({ store, cursor }: { store: Store; cursor: MailPollCursor }): Promise<void> {
	await store.put<MailPollCursor>(POLL_CURSOR_KEY, cursor);
}

async function fetchNewMessages({
	client,
	url,
	timeField,
	extraFilter,
	select,
	cursor,
	maxMessages,
}: {
	client: Client;
	url: string;
	timeField: MailTimeField;
	extraFilter?: string;
	select?: string;
	cursor: MailPollCursor;
	maxMessages: number;
}): Promise<{ messages: Message[]; cursor: MailPollCursor }> {
	const since = new Date(cursor.epochMilliSeconds).toISOString();
	const filter = isNil(extraFilter)
		? `${timeField} ge ${since}`
		: `${timeField} ge ${since} and ${extraFilter}`;
	const request = client
		.api(`${url}?$filter=${filter}`)
		.orderby(`${timeField} asc`)
		.top(PAGE_SIZE);
	let response: PageCollection = await (isNil(select) ? request : request.select(select)).get();

	const latestAllowed = Date.now() + FUTURE_SKEW_MS;
	const unseen = new Map<string, Message>();
	let pages = 0;
	for (;;) {
		for (const message of response.value as Message[]) {
			if (isNil(message.id) || unseen.has(message.id)) {
				continue;
			}
			const epoch = messageEpoch({ message, timeField });
			if (Number.isNaN(epoch) || epoch > latestAllowed) {
				continue;
			}
			if (isUnseen({ epoch, messageId: message.id, cursor })) {
				unseen.set(message.id, message);
			}
		}
		const nextLink = response['@odata.nextLink'];
		pages += 1;
		if (unseen.size >= maxMessages || isNil(nextLink) || pages >= MAX_PAGES) {
			break;
		}
		response = await client.api(nextLink).get();
	}

	const handled = [...unseen.values()]
		.sort((a, b) => messageEpoch({ message: a, timeField }) - messageEpoch({ message: b, timeField }))
		.slice(0, maxMessages);
	return { messages: handled, cursor: advanceCursor({ cursor, messages: handled, timeField }) };
}

async function sampleMessages({
	client,
	url,
	timeField,
	matches,
	sampleSize,
	maxMessages,
}: {
	client: Client;
	url: string;
	timeField: MailTimeField;
	matches: (message: Message) => boolean;
	sampleSize: number;
	maxMessages: number;
}): Promise<Message[]> {
	let response: PageCollection = await client
		.api(url)
		.orderby(`${timeField} desc`)
		.top(PAGE_SIZE)
		.get();
	const sample: Message[] = [];
	const seen = new Set<string>();
	let scanned = 0;
	let pages = 0;
	for (;;) {
		for (const message of response.value as Message[]) {
			scanned += 1;
			if (isNil(message.id) || seen.has(message.id)) {
				continue;
			}
			seen.add(message.id);
			if (matches(message)) {
				sample.push(message);
			}
		}
		const nextLink = response['@odata.nextLink'];
		pages += 1;
		if (
			sample.length >= sampleSize ||
			scanned >= maxMessages ||
			isNil(nextLink) ||
			pages >= MAX_PAGES
		) {
			break;
		}
		response = await client.api(nextLink).get();
	}
	return sample
		.sort((a, b) => messageEpoch({ message: b, timeField }) - messageEpoch({ message: a, timeField }))
		.slice(0, sampleSize);
}

type MailTimeField = 'receivedDateTime' | 'createdDateTime';

type MailPollCursor = {
	epochMilliSeconds: number;
	seenMessageIds: string[] | null;
};

export const mailPoll = {
	startCursor,
	readCursor,
	saveCursor,
	fetchNewMessages,
	sampleMessages,
};

export type { MailPollCursor, MailTimeField };
