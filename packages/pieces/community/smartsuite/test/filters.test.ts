import { afterEach, describe, expect, test, vi } from 'vitest';
import { findRecords } from '../src/lib/actions/find-records';
import { upsertRecord, upsertRecordById } from '../src/lib/actions/upsert-record';
import { run, SeenRequest, stubFetch } from './helpers';

const TYPES = {
	title: 'recordtitlefield',
	s_status: 'statusfield',
	s_number: 'numberfield',
	s_duration: 'durationfield',
	s_multi: 'multipleselectfield',
	s_tags: 'tagsfield',
	s_date: 'datefield',
};

const TABLE = {
	id: 't1',
	name: 'Tasks',
	structure: Object.entries(TYPES).map(([slug, field_type]) => ({ slug, label: slug, field_type, params: {} })),
};

const day = { date_mode: 'exact_date', date_mode_value: '2026-02-01' };

const CASES: [string, string, unknown[]][] = [
	['title', 'A', [{ field: 'title', comparison: 'is', value: 'A' }]],
	['s_status', 'complete', [{ field: 's_status', comparison: 'is', value: 'complete' }]],
	['s_number', '5', [{ field: 's_number', comparison: 'is_equal_to', value: '5' }]],
	['s_duration', '60', [{ field: 's_duration', comparison: 'is_equal_to', value: '60' }]],
	['s_multi', 'c1', [{ field: 's_multi', comparison: 'has_any_of', value: ['c1'] }]],
	['s_tags', 'c1', [{ field: 's_tags', comparison: 'has_any_of', value: ['c1'] }]],
	['s_date', '2026-02-01', [{ field: 's_date', comparison: 'is_on_or_after', value: day }, { field: 's_date', comparison: 'is_on_or_before', value: day }]],
	['s_date', '2026-02-01T10:00:00.000Z', [{ field: 's_date', comparison: 'is_on_or_after', value: day }, { field: 's_date', comparison: 'is_on_or_before', value: day }]],
	['s_date', 'next week', [{ field: 's_date', comparison: 'is', value: 'next week' }]],
	['s_unknown', 'A', [{ field: 's_unknown', comparison: 'is', value: 'A' }]],
];

function stubTable(): SeenRequest[] {
	return stubFetch((request) => {
		if (request.method === 'GET') return { body: TABLE };
		return request.path.endsWith('/records/list/') ? { body: { items: [], total: 0 } } : { status: 201, body: { id: 'r1' } };
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('match filter by field type', () => {
	test.each(CASES)('Find Records on %s = %s', async (slug, value, fields) => {
		const seen = stubTable();
		await run(findRecords)({ tableId: 't1', searchField: slug, searchValue: value });
		expect(seen[1].body).toEqual({ filter: { operator: 'and', fields } });
	});

	test.each(CASES)('Create or Update Record on %s = %s', async (slug, value, fields) => {
		for (const action of [upsertRecord, upsertRecordById]) {
			const seen = stubTable();
			await run(action)({ tableId: 't1', matchField: slug, matchValue: value, fields: {} });
			expect(seen[1].body).toEqual({ filter: { operator: 'and', fields } });
		}
	});

	test.each(['s_multi', 's_tags'])('creates %s with a list', async (slug) => {
		const seen = stubTable();
		await run(upsertRecord)({ tableId: 't1', matchField: slug, matchValue: 'c1', fields: {} });
		expect(seen[2].body).toEqual({ [slug]: ['c1'] });
	});
});
