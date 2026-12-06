import { AuthenticationType, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { OAuth2PropertyValue, Store } from '@activepieces/pieces-framework';
import { SalesforceRecord, salesforceUtils } from './utils';

async function sendQueryRequest({ auth, url, queryParams, deadline }: SendQueryRequestParams): Promise<QueryPage> {
	const remaining = deadline - Date.now();
	if (remaining <= 0) {
		throw new Error('Salesforce poll deadline reached before every request finished. The next check retries the same window.');
	}
	const response = await httpClient.sendRequest<unknown>({
		method: HttpMethod.GET,
		url,
		queryParams,
		headers: { Accept: 'application/json' },
		timeout: Math.min(REQUEST_TIMEOUT_MS, remaining),
		authentication: {
			type: AuthenticationType.BEARER_TOKEN,
			token: auth.access_token,
		},
	});
	const body = response.body;
	if (!salesforceUtils.isRecord(body) || !Array.isArray(body['records'])) {
		throw new Error('Salesforce returned a query response without records. The next check retries the same window.');
	}
	const records = body['records'].filter(salesforceUtils.isRecord);
	const nextRecordsUrl = typeof body['nextRecordsUrl'] === 'string' ? body['nextRecordsUrl'] : undefined;
	return { records, done: body['done'] !== false, nextRecordsUrl };
}

async function querySalesforceAllPages({ auth, soql, deadline, maxRecords, stopWhen }: QueryAllPagesParams): Promise<QueryAllPagesResult> {
	const instanceUrl = auth.data['instance_url'];
	let page = await sendQueryRequest({
		auth,
		url: `${instanceUrl}/services/data/v56.0/query`,
		queryParams: { q: soql },
		deadline,
	});
	const records: SalesforceRecord[] = [...page.records];
	while (!page.done && page.nextRecordsUrl !== undefined) {
		if (stopWhen !== undefined && stopWhen(records)) {
			return { records, complete: true };
		}
		if (Date.now() >= deadline - PAGING_RESERVE_MS || (maxRecords !== undefined && records.length >= maxRecords)) {
			return { records, complete: false };
		}
		page = await sendQueryRequest({ auth, url: `${instanceUrl}${page.nextRecordsUrl}`, deadline });
		records.push(...page.records);
	}
	return { records, complete: true };
}

async function queryAllPagesOrThrow({ auth, soql, deadline }: QueryAllPagesParams): Promise<SalesforceRecord[]> {
	const { records, complete } = await querySalesforceAllPages({ auth, soql, deadline });
	if (!complete) {
		throw new Error('Salesforce did not return every page of the poll before the deadline. The next check retries the same window.');
	}
	return records;
}

async function fetchRecordsByIds({ auth, object, ids, deadline, clauses }: FetchRecordsByIdsParams): Promise<Map<string, SalesforceRecord>> {
	const byId = new Map<string, SalesforceRecord>();
	for (let i = 0; i < ids.length; i += FIELDS_ALL_LIMIT) {
		if (Date.now() >= deadline) {
			throw new Error('Salesforce poll deadline reached while reading records. The next check retries the same window.');
		}
		const chunk = ids.slice(i, i + FIELDS_ALL_LIMIT);
		const list = chunk.map((id) => `'${salesforceUtils.escapeSoqlValue(id)}'`).join(',');
		const records = await queryAllPagesOrThrow({
			auth,
			soql: `SELECT FIELDS(ALL) FROM ${object}${buildWhere([`Id IN (${list})`, ...(clauses ?? [])])} LIMIT ${FIELDS_ALL_LIMIT}`,
			deadline,
		});
		for (const record of records) {
			const id = record['Id'];
			if (typeof id === 'string') {
				byId.set(id, record);
			}
		}
	}
	return byId;
}

function pollWindow({ lastFetchEpochMS }: { lastFetchEpochMS: number }): PollWindow {
	const untilMs = Math.floor(Date.now() / 1000) * 1000;
	return { sinceMs: lastFetchEpochMS, untilMs };
}

function toSoqlDateTime(ms: number): string {
	return new Date(ms).toISOString();
}

function parseSalesforceDate(value: unknown): number {
	if (typeof value !== 'string' || value.length === 0) {
		return NaN;
	}
	return Date.parse(value);
}

function secondStart(ms: number): number {
	return Math.floor(ms / 1000) * 1000;
}

function createDeadline(): number {
	return Date.now() + POLL_DEADLINE_MS;
}

function buildWhere(clauses: string[]): string {
	return clauses.length === 0 ? '' : ` WHERE ${clauses.join(' AND ')}`;
}

async function fetchWindow({
	auth,
	store,
	object,
	dateField,
	filters,
	userConditions,
	lastFetchEpochMS,
	sinceMs,
	deadline,
}: FetchWindowParams): Promise<FetchWindowResult> {
	const extraClauses = [...(filters ?? [])];
	if (userConditions !== undefined && userConditions.trim().length > 0) {
		extraClauses.push(`(${userConditions})`);
	}

	if (lastFetchEpochMS === 0) {
		const records = await queryAllPagesOrThrow({
			auth,
			soql: `SELECT FIELDS(ALL) FROM ${object}${buildWhere(extraClauses)} ORDER BY ${dateField} DESC LIMIT ${TEST_SAMPLE_SIZE}`,
			deadline,
		});
		const items = records
			.map((record) => ({ epochMilliSeconds: parseSalesforceDate(record[dateField]), data: record }))
			.filter((item) => !Number.isNaN(item.epochMilliSeconds));
		return { items, sinceMs: 0, part: { label: object, completeBefore: Number.POSITIVE_INFINITY, cut: false } };
	}

	const since = sinceMs ?? (await readScanSince({ store, lastFetchEpochMS }));
	const scan = await scanWindow({
		auth,
		store,
		label: object,
		dateField,
		sinceMs: since,
		untilMs: pollWindow({ lastFetchEpochMS }).untilMs,
		deadline,
		buildSoql: ({ sinceIso, untilIso }) =>
			`SELECT Id, ${dateField} FROM ${object}${buildWhere([`${dateField} > ${sinceIso}`, `${dateField} < ${untilIso}`, ...extraClauses])} ORDER BY ${dateField} ASC, Id ASC`,
		buildSecondSoql: ({ secondIso, afterId }) =>
			`SELECT Id, ${dateField} FROM ${object}${buildWhere([`${dateField} = ${secondIso}`, ...(afterId === undefined ? [] : [`Id > '${salesforceUtils.escapeSoqlValue(afterId)}'`]), ...extraClauses])} ORDER BY Id ASC LIMIT ${MAX_ROWS_PER_POLL + 1}`,
	});
	const untilMs = pollWindow({ lastFetchEpochMS }).untilMs;
	const rows = toWindowRows({ records: scan.records, dateField });
	const byId = await fetchRecordsByIds({
		auth,
		object,
		ids: rows.map((row) => row.id),
		deadline,
		clauses: [`${dateField} < ${toSoqlDateTime(untilMs)}`, ...extraClauses],
	});
	const drainSecondMs = scan.part.drain?.second;
	const items: PollItem[] = [];
	for (const row of rows) {
		const record = byId.get(row.id);
		if (record === undefined) {
			continue;
		}
		const epoch = parseSalesforceDate(record[dateField]);
		if (Number.isNaN(epoch) || epoch >= untilMs || (drainSecondMs !== undefined && secondStart(epoch) !== drainSecondMs)) {
			continue;
		}
		items.push({ epochMilliSeconds: epoch, data: record });
	}
	return { items, sinceMs: since, part: scan.part };
}

async function drainSecond({ auth, buildSecondSoql, second, afterId, deadline }: DrainSecondParams): Promise<DrainResult> {
	const fetched = await queryAllPagesOrThrow({
		auth,
		soql: buildSecondSoql({ secondIso: toSoqlDateTime(second), afterId }),
		deadline,
	});
	const records = fetched.slice(0, MAX_ROWS_PER_POLL);
	const lastRecordId = records[records.length - 1]?.['Id'];
	const final = fetched.length <= MAX_ROWS_PER_POLL || typeof lastRecordId !== 'string';
	return { records, final, second, lastId: typeof lastRecordId === 'string' ? lastRecordId : afterId };
}

function drainPart({ label, drain }: { label: string; drain: DrainResult }): ScanPart {
	return {
		label,
		completeBefore: drain.final ? drain.second + 1000 : drain.second,
		cut: true,
		drain: { second: drain.second, final: drain.final, lastId: drain.lastId },
	};
}

async function scanWindow({ auth, store, label, buildSoql, buildSecondSoql, dateField, sinceMs, untilMs, deadline }: ScanWindowParams): Promise<ScanWindowResult> {
	const cursors = await readCursors({ store });
	const cursor = cursors[label];
	if (cursor?.second !== undefined) {
		console.warn(`Salesforce ${label}: still reading the rows that share ${toSoqlDateTime(cursor.second)}.`);
		const drain = await drainSecond({ auth, buildSecondSoql, second: cursor.second, afterId: cursor.lastId, deadline });
		return { records: drain.records, part: drainPart({ label, drain }) };
	}
	const { records, complete } = await querySalesforceAllPages({
		auth,
		soql: buildSoql({ sinceIso: toSoqlDateTime(sinceMs), untilIso: toSoqlDateTime(untilMs) }),
		deadline,
		maxRecords: MAX_ROWS_PER_POLL,
	});
	const rows = records
		.map((record) => ({ record, epoch: parseSalesforceDate(record[dateField]) }))
		.filter((row) => !Number.isNaN(row.epoch));
	if (complete && rows.length <= MAX_ROWS_PER_POLL) {
		return { records: rows.map((row) => row.record), part: { label, completeBefore: untilMs, cut: false } };
	}
	const capped = rows.slice(0, MAX_ROWS_PER_POLL);
	const lastSecond = secondStart(capped[capped.length - 1]?.epoch ?? untilMs);
	const kept = capped.filter((row) => row.epoch < lastSecond);
	console.warn(
		`Salesforce ${label}: more rows changed since the last check than one check reads. Read up to ${toSoqlDateTime(lastSecond)}; the rest is read on the next check.`,
	);
	if (kept.length > 0) {
		return { records: kept.map((row) => row.record), part: { label, completeBefore: lastSecond, cut: true } };
	}
	const drain = await drainSecond({ auth, buildSecondSoql, second: lastSecond, afterId: undefined, deadline });
	return { records: drain.records, part: drainPart({ label, drain }) };
}

function settleScans({ parts, lastFetchEpochMS }: { parts: ScanPart[]; lastFetchEpochMS: number }): Settlement {
	const cutActive = parts.some((part) => part.cut);
	const boundMs = Math.min(...parts.map((part) => part.completeBefore));
	const usable = (part: ScanPart): boolean => {
		if (part.drain === undefined) {
			return true;
		}
		return part.drain.final ? part.drain.second + 1000 <= boundMs : part.drain.second === boundMs;
	};
	const withinBound = (epoch: number): boolean => !cutActive || epoch < boundMs;
	const accepts = ({ part, epoch }: { part: ScanPart; epoch: number }): boolean =>
		part.drain === undefined ? withinBound(epoch) : usable(part);
	const emitEpoch = ({ part, epoch }: { part: ScanPart; epoch: number }): number =>
		part.drain !== undefined && !part.drain.final && usable(part) ? lastFetchEpochMS + 1 : epoch;
	return {
		boundMs,
		cutActive,
		withinBound,
		accepts,
		emitEpoch,
		acceptItems: ({ part, items }) =>
			items
				.filter((item) => accepts({ part, epoch: item.epochMilliSeconds }))
				.map((item) => ({ ...item, epochMilliSeconds: emitEpoch({ part, epoch: item.epochMilliSeconds }) })),
		commit: async ({ store }) => {
			const drains = parts.filter((part) => part.drain !== undefined && usable(part));
			if (drains.length > 0) {
				const latest = await readCursors({ store });
				const updated = { ...latest };
				for (const part of drains) {
					updated[part.label] = part.drain === undefined || part.drain.final ? {} : { second: part.drain.second, lastId: part.drain.lastId };
				}
				await store.put<Record<string, CursorState>>(CURSORS_KEY, updated);
			}
			if (cutActive && Number.isFinite(boundMs)) {
				await saveScannedThrough({ store, untilMs: boundMs });
			}
		},
	};
}

async function readCursors({ store }: { store: Store }): Promise<Record<string, CursorState>> {
	return (await store.get<Record<string, CursorState>>(CURSORS_KEY)) ?? {};
}

async function readScanSince({ store, lastFetchEpochMS }: { store: Store; lastFetchEpochMS: number }): Promise<number> {
	const scannedThrough = await store.get<number>(SCANNED_THROUGH_KEY);
	return scannedThrough === null ? lastFetchEpochMS : Math.max(lastFetchEpochMS, scannedThrough - 1);
}

async function saveScannedThrough({ store, untilMs }: { store: Store; untilMs: number }): Promise<void> {
	await store.put<number>(SCANNED_THROUGH_KEY, untilMs);
}

async function resetScanCursor({ store, isRepublish }: { store: Store; isRepublish: boolean | undefined }): Promise<void> {
	if (!isRepublish) {
		await store.delete(SCANNED_THROUGH_KEY);
		await store.delete(CURSORS_KEY);
	}
}

function toWindowRows({ records, dateField }: { records: SalesforceRecord[]; dateField: string }): WindowRow[] {
	const rows: WindowRow[] = [];
	for (const record of records) {
		const id = record['Id'];
		const epoch = parseSalesforceDate(record[dateField]);
		if (typeof id === 'string' && !Number.isNaN(epoch)) {
			rows.push({ id, epoch });
		}
	}
	return rows;
}

function isSalesforceErrorCode({ error, errorCode }: { error: unknown; errorCode: string }): boolean {
	if (typeof error !== 'object' || error === null || !('response' in error)) {
		return false;
	}
	const response = error.response;
	if (typeof response !== 'object' || response === null || !('body' in response)) {
		return false;
	}
	const body = response.body;
	if (typeof body === 'string') {
		return body.includes(errorCode);
	}
	if (Array.isArray(body)) {
		return body.some((entry) => salesforceUtils.isRecord(entry) && entry['errorCode'] === errorCode);
	}
	return false;
}

export const salesforcePolling = {
	querySalesforceAllPages,
	queryAllPagesOrThrow,
	fetchRecordsByIds,
	fetchWindow,
	pollWindow,
	toSoqlDateTime,
	parseSalesforceDate,
	createDeadline,
	isSalesforceErrorCode,
	scanWindow,
	settleScans,
	readScanSince,
	saveScannedThrough,
	resetScanCursor,
};

const REQUEST_TIMEOUT_MS = 20_000;
const POLL_DEADLINE_MS = 45_000;
const PAGING_RESERVE_MS = 15_000;
const FIELDS_ALL_LIMIT = 200;
const TEST_SAMPLE_SIZE = 5;
const SCANNED_THROUGH_KEY = 'scannedThrough';
const CURSORS_KEY = 'pollCursors';


export const MAX_ROWS_PER_POLL = 2_000;

export type PollItem = {
	epochMilliSeconds: number;
	data: SalesforceRecord;
};

export type ScanPart = {
	label: string;
	completeBefore: number;
	cut: boolean;
	drain?: { second: number; final: boolean; lastId: string | undefined };
};

export type Settlement = {
	boundMs: number;
	cutActive: boolean;
	withinBound: (epoch: number) => boolean;
	accepts: (params: { part: ScanPart; epoch: number }) => boolean;
	emitEpoch: (params: { part: ScanPart; epoch: number }) => number;
	acceptItems: (params: { part: ScanPart; items: PollItem[] }) => PollItem[];
	commit: (params: { store: Store }) => Promise<void>;
};

export type PollWindow = {
	sinceMs: number;
	untilMs: number;
};

type QueryPage = {
	records: SalesforceRecord[];
	done: boolean;
	nextRecordsUrl: string | undefined;
};

type SendQueryRequestParams = {
	auth: OAuth2PropertyValue;
	url: string;
	queryParams?: Record<string, string>;
	deadline: number;
};

type QueryAllPagesParams = {
	auth: OAuth2PropertyValue;
	soql: string;
	deadline: number;
	maxRecords?: number;
	stopWhen?: (records: SalesforceRecord[]) => boolean;
};

type QueryAllPagesResult = {
	records: SalesforceRecord[];
	complete: boolean;
};

type FetchRecordsByIdsParams = {
	auth: OAuth2PropertyValue;
	object: string;
	ids: string[];
	deadline: number;
	clauses?: string[];
};

type FetchWindowParams = {
	auth: OAuth2PropertyValue;
	store: Store;
	object: string;
	dateField: string;
	filters?: string[];
	userConditions?: string;
	lastFetchEpochMS: number;
	sinceMs?: number;
	deadline: number;
};

type FetchWindowResult = {
	items: PollItem[];
	sinceMs: number;
	part: ScanPart;
};

type CursorState = {
	second?: number;
	lastId?: string;
};

type SecondSoqlParams = {
	secondIso: string;
	afterId: string | undefined;
};

type DrainSecondParams = {
	auth: OAuth2PropertyValue;
	buildSecondSoql: (params: SecondSoqlParams) => string;
	second: number;
	afterId: string | undefined;
	deadline: number;
};

type DrainResult = {
	records: SalesforceRecord[];
	final: boolean;
	second: number;
	lastId: string | undefined;
};

type ScanWindowParams = {
	auth: OAuth2PropertyValue;
	store: Store;
	label: string;
	buildSoql: (window: { sinceIso: string; untilIso: string }) => string;
	buildSecondSoql: (params: SecondSoqlParams) => string;
	dateField: string;
	sinceMs: number;
	untilMs: number;
	deadline: number;
};

type ScanWindowResult = {
	records: SalesforceRecord[];
	part: ScanPart;
};

type WindowRow = {
	id: string;
	epoch: number;
};
