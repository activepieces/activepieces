import { Store } from '@activepieces/pieces-framework';
import { CONTACT_INCLUDE, ConstantContactListCapError, ConstantContactListDeadlineError, ccClient } from './client';
import { UnknownRecord, ccData } from './types';

function readState(raw: unknown): PollState | undefined {
	const scannedThrough = ccData.textAt({ value: raw, key: 'scanned_through' });
	if (scannedThrough === undefined || Number.isNaN(Date.parse(scannedThrough))) {
		return undefined;
	}
	const windowMs = ccData.numberAt({ value: raw, key: 'window_ms' });
	const enabledAt = ccData.textAt({ value: raw, key: 'enabled_at' });
	const rescanFrom = ccData.textAt({ value: raw, key: 'rescan_from' });
	return {
		scanned_through: scannedThrough,
		recent: ccData.stringsAt({ value: raw, key: 'recent' }),
		...(windowMs !== undefined && windowMs >= MIN_WINDOW_MS ? { window_ms: Math.floor(windowMs) } : {}),
		...(enabledAt !== undefined && !Number.isNaN(Date.parse(enabledAt)) ? { enabled_at: enabledAt } : {}),
		...(rescanFrom !== undefined && !Number.isNaN(Date.parse(rescanFrom)) ? { rescan_from: rescanFrom } : {}),
	};
}

function eventTime({ contact, config }: { contact: UnknownRecord; config: ContactPollConfig }): string {
	const holder = config.timestampField === 'opt_out_date' ? ccData.recordAt({ value: contact, key: 'email_address' }) : contact;
	return ccData.textAt({ value: holder, key: config.timestampField }) ?? '';
}

function eventKey({ contact, config }: { contact: UnknownRecord; config: ContactPollConfig }): string {
	return `${ccData.textAt({ value: contact, key: 'contact_id' }) ?? ''}|${eventTime({ contact, config })}`;
}

function keyTime(key: string): number {
	return epochOf(key.slice(key.indexOf('|') + 1));
}

function epochOf(text: string): number {
	const parsed = Date.parse(text);
	return Number.isNaN(parsed) ? 0 : parsed;
}

async function onEnable({ store, isRepublish, config, now = Date.now }: { store: Store; isRepublish: boolean | undefined; config: ContactPollConfig; now?: () => number }): Promise<void> {
	if (isRepublish === true && readState(await store.get<unknown>(config.storeKey)) !== undefined) {
		return;
	}
	const enabledAt = new Date(now()).toISOString();
	await store.put<PollState>(config.storeKey, { scanned_through: enabledAt, recent: [], enabled_at: enabledAt });
}

function onDisable(): Promise<void> {
	return Promise.resolve();
}

async function poll({
	accessToken,
	store,
	config,
	now = Date.now,
	maxItems = MAX_ITEMS_PER_POLL,
}: {
	accessToken: string;
	store: Store;
	config: ContactPollConfig;
	now?: () => number;
	maxItems?: number;
}): Promise<UnknownRecord[]> {
	const pollStart = now();
	const state = readState(await store.get<unknown>(config.storeKey));
	if (state === undefined) {
		const enabledAt = new Date(pollStart).toISOString();
		await store.put<PollState>(config.storeKey, { scanned_through: enabledAt, recent: [], enabled_at: enabledAt });
		return [];
	}
	const scannedThrough = epochOf(state.scanned_through);
	const enabledAt = state.enabled_at === undefined ? Number.NEGATIVE_INFINITY : epochOf(state.enabled_at);
	const window = await fetchNewWindow({ accessToken, config, scannedThrough, windowMs: state.window_ms, pollStart, now, maxItems });
	if (window.contacts === undefined) {
		await store.put<PollState>(config.storeKey, { ...state, window_ms: window.windowMs });
		return [];
	}
	const { end } = window;
	const recentFloor = state.recent.length >= MAX_RECENT_KEYS ? state.recent.reduce((lowest, key) => Math.min(lowest, keyTime(key)), Number.POSITIVE_INFINITY) : Number.NEGATIVE_INFINITY;
	const rescanStart = Math.max(state.rescan_from === undefined ? scannedThrough - OVERLAP_MS : epochOf(state.rescan_from), enabledAt, recentFloor);
	const rescan = await rescanBehind({ accessToken, config, from: rescanStart, to: scannedThrough, pollStart, now, maxItems });
	const contacts = [...rescan.contacts.filter((contact) => epochOf(eventTime({ contact, config })) > recentFloor), ...window.contacts];
	const seen = new Set(state.recent);
	const unseen = new Map(
		contacts
			.filter((contact) => ccData.textAt({ value: contact, key: 'contact_id' }) !== undefined)
			.map((contact): [string, UnknownRecord] => [eventKey({ contact, config }), contact])
			.filter(([key]) => !seen.has(key))
			.reverse(),
	);
	const fresh = [...unseen.values()].sort((a, b) => epochOf(eventTime({ contact: a, config })) - epochOf(eventTime({ contact: b, config })));
	const pendingRescan = rescan.reached < scannedThrough ? rescan.reached : undefined;
	const recentCutoff = Math.min(end - OVERLAP_MS, pendingRescan ?? Number.POSITIVE_INFINITY) - MIN_WINDOW_MS;
	const recent = [
		...new Set([
			...state.recent.filter((key) => keyTime(key) >= recentCutoff),
			...contacts.filter((contact) => epochOf(eventTime({ contact, config })) >= recentCutoff).map((contact) => eventKey({ contact, config })),
		]),
	].sort((a, b) => keyTime(a) - keyTime(b));
	await store.put<PollState>(config.storeKey, {
		scanned_through: new Date(end).toISOString(),
		recent: recent.slice(-MAX_RECENT_KEYS),
		...(window.windowMs === undefined ? {} : { window_ms: window.windowMs }),
		...(state.enabled_at === undefined || enabledAt < recentCutoff ? {} : { enabled_at: state.enabled_at }),
		...(pendingRescan === undefined ? {} : { rescan_from: new Date(pendingRescan).toISOString() }),
	});
	return fresh;
}

async function fetchNewWindow({
	accessToken,
	config,
	scannedThrough,
	windowMs,
	pollStart,
	now,
	maxItems,
}: {
	accessToken: string;
	config: ContactPollConfig;
	scannedThrough: number;
	windowMs: number | undefined;
	pollStart: number;
	now: () => number;
	maxItems: number;
}): Promise<{ contacts: UnknownRecord[]; end: number; windowMs: number | undefined } | { contacts: undefined; windowMs: number }> {
	let end = Math.max(Math.min(pollStart, windowMs === undefined ? pollStart : scannedThrough + windowMs), scannedThrough + 1);
	let narrowed = windowMs !== undefined;
	for (;;) {
		const oneSecond = end - scannedThrough <= MIN_WINDOW_MS;
		try {
			const contacts = await listRange({ accessToken, config, start: scannedThrough, end, maxItems: oneSecond ? Math.max(maxItems, SAME_SECOND_MAX_ITEMS) : maxItems, deadlineMs: Math.max(pollStart + NEW_WINDOW_BUDGET_MS - now(), 1) });
			return { contacts, end, windowMs: narrowed && end < pollStart ? Math.max((end - scannedThrough) * 2, MIN_WINDOW_MS) : undefined };
		} catch (error) {
			if (!(error instanceof ConstantContactListCapError) && !(error instanceof ConstantContactListDeadlineError)) {
				throw error;
			}
			if (error instanceof ConstantContactListDeadlineError || now() - pollStart > NEW_WINDOW_BUDGET_MS) {
				if (windowMs === MIN_WINDOW_MS && oneSecond) {
					throw new Error(
						`Constant Contact ${config.operation}: the contacts in the second after ${new Date(scannedThrough).toISOString()} could not be read within one poll, twice in a row, so the trigger cannot move past them. Disable and re-enable the trigger to skip this batch.`,
					);
				}
				return { contacts: undefined, windowMs: Math.max(Math.floor((end - scannedThrough) / 2), MIN_WINDOW_MS) };
			}
			if (oneSecond) {
				throw new Error(
					`Constant Contact ${config.operation}: more than ${SAME_SECOND_MAX_ITEMS} contacts share the second after ${new Date(scannedThrough).toISOString()}, so the trigger cannot page past them. Disable and re-enable the trigger to skip this batch.`,
				);
			}
			end = scannedThrough + Math.floor((end - scannedThrough) / 2);
			narrowed = true;
		}
	}
}

async function rescanBehind({
	accessToken,
	config,
	from,
	to,
	pollStart,
	now,
	maxItems,
}: {
	accessToken: string;
	config: ContactPollConfig;
	from: number;
	to: number;
	pollStart: number;
	now: () => number;
	maxItems: number;
}): Promise<{ contacts: UnknownRecord[]; reached: number }> {
	const contacts: UnknownRecord[] = [];
	let reached = from;
	let segmentEnd = to;
	while (reached < to && now() - pollStart < POLL_BUDGET_MS) {
		const oneSecond = segmentEnd - reached <= MIN_WINDOW_MS;
		try {
			contacts.push(...(await listRange({ accessToken, config, start: reached, end: segmentEnd, maxItems: oneSecond ? Math.max(maxItems, SAME_SECOND_MAX_ITEMS) : maxItems, deadlineMs: Math.max(pollStart + POLL_BUDGET_MS - now(), 1) })));
			reached = segmentEnd;
			segmentEnd = to;
		} catch (error) {
			if (error instanceof ConstantContactListDeadlineError) {
				break;
			}
			if (!(error instanceof ConstantContactListCapError)) {
				throw error;
			}
			if (oneSecond) {
				throw new Error(
					`Constant Contact ${config.operation}: more than ${SAME_SECOND_MAX_ITEMS} contacts share the second after ${new Date(reached).toISOString()}, so the trigger cannot page past them. Disable and re-enable the trigger to skip this batch.`,
				);
			} else {
				segmentEnd = reached + Math.floor((segmentEnd - reached) / 2);
			}
		}
	}
	return { contacts, reached: Math.min(reached, to) };
}

function listRange({ accessToken, config, start, end, maxItems, deadlineMs }: { accessToken: string; config: ContactPollConfig; start: number; end: number; maxItems: number; deadlineMs: number }): Promise<UnknownRecord[]> {
	return ccClient.listAll({
		accessToken,
		path: '/contacts',
		key: 'contacts',
		operation: config.operation,
		query: {
			...config.query,
			[config.afterParam]: new Date(start).toISOString(),
			[config.beforeParam]: new Date(end).toISOString(),
			include: CONTACT_INCLUDE,
			limit: PAGE_SIZE,
		},
		maxItems,
		deadlineMs,
	});
}

async function sample({ accessToken, config, now = Date.now }: { accessToken: string; config: ContactPollConfig; now?: () => number }): Promise<UnknownRecord[]> {
	for (const lookbackMs of SAMPLE_LOOKBACKS_MS) {
		const page = await ccClient.listPage({
			accessToken,
			path: '/contacts',
			key: 'contacts',
			operation: config.operation,
			query: {
				...config.query,
				...(lookbackMs === undefined ? {} : { [config.afterParam]: new Date(now() - lookbackMs).toISOString() }),
				include: CONTACT_INCLUDE,
				limit: SAMPLE_PAGE_SIZE,
			},
		});
		if (page.items.length > 0 || lookbackMs === undefined) {
			return [...page.items].sort((a, b) => epochOf(eventTime({ contact: b, config })) - epochOf(eventTime({ contact: a, config }))).slice(0, SAMPLE_SIZE);
		}
	}
	return [];
}

const OVERLAP_MS = 5 * 60 * 1000;
const PAGE_SIZE = 500;
const MAX_ITEMS_PER_POLL = 5000;
const MIN_WINDOW_MS = 1000;
const MAX_RECENT_KEYS = 5000;
const SAMPLE_SIZE = 5;
const SAMPLE_PAGE_SIZE = 500;
const SAMPLE_LOOKBACKS_MS: (number | undefined)[] = [60 * 60 * 1000, 7 * 24 * 60 * 60 * 1000, undefined];
const POLL_BUDGET_MS = 40_000;
const NEW_WINDOW_BUDGET_MS = 30_000;
const SAME_SECOND_MAX_ITEMS = 50_000;

export const SAMPLE_CONTACT = {
	contact_id: '1618ae62-4752-11e9-9c8a-fa163e6b01c1',
	email_address: {
		address: 'jane.doe@example.com',
		permission_to_send: 'explicit',
		created_at: '2026-11-01T10:00:00Z',
		updated_at: '2026-11-01T10:00:00Z',
		opt_in_source: 'Account',
		opt_in_date: '2026-11-01T10:00:00Z',
		confirm_status: 'off',
	},
	first_name: 'Jane',
	last_name: 'Doe',
	job_title: 'Owner',
	company_name: 'Example Co',
	create_source: 'Account',
	update_source: 'Account',
	created_at: '2026-11-01T10:00:00Z',
	updated_at: '2026-11-01T10:00:00Z',
	phone_numbers: [{ phone_number_id: 'a2b3c4d5-0000-11e9-9c8a-fa163e6b01c1', phone_number: '+1 555 0100', kind: 'mobile' }],
	street_addresses: [],
	custom_fields: [],
	list_memberships: ['07936f78-662a-11eb-af0a-fa163e56c9b0'],
	taggings: [],
};

export const SAMPLE_UNSUBSCRIBED_CONTACT = {
	...SAMPLE_CONTACT,
	email_address: {
		...SAMPLE_CONTACT.email_address,
		permission_to_send: 'unsubscribed',
		updated_at: '2026-11-05T09:30:00Z',
		opt_out_source: 'Contact',
		opt_out_date: '2026-11-05T09:30:00Z',
		opt_out_reason: 'Too many emails',
	},
	updated_at: '2026-11-05T09:30:00Z',
};

export const contactPolling = { onEnable, onDisable, poll, sample, readState };

export type ContactPollConfig = {
	storeKey: string;
	operation: string;
	afterParam: 'created_after' | 'updated_after' | 'optout_after';
	beforeParam: 'created_before' | 'updated_before' | 'optout_before';
	timestampField: 'created_at' | 'updated_at' | 'opt_out_date';
	query: Record<string, string>;
};

export type PollState = {
	scanned_through: string;
	recent: string[];
	window_ms?: number;
	enabled_at?: string;
	rescan_from?: string;
};
