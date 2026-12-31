import { QdrantClient } from '@qdrant/js-client-rest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AppConnectionType,
	AppConnectionValueForAuthProperty,
	InputPropertyMap,
	StaticPropsValue,
} from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { addPointsToCollection } from '../src/lib/actions/add-points';
import { deletePoints } from '../src/lib/actions/delete-points';
import { getPoints } from '../src/lib/actions/get-points';
import { searchPoints } from '../src/lib/actions/search-points';
import { qdrantAuth } from '../src/lib/auth';
import { qdrantUtils } from '../src/lib/common/utils';

const UUID_A = '5c56c793-69f3-4fbf-87e6-c4bf54c28c26';
const UUID_B = '550e8400-e29b-41d4-a716-446655440000';

const auth: AppConnectionValueForAuthProperty<typeof qdrantAuth> = {
	type: AppConnectionType.CUSTOM_AUTH,
	props: { serverAddress: 'https://qdrant.example.com:6333', key: 'test-key' },
};

afterEach(() => {
	vi.restoreAllMocks();
});

function context<Props extends InputPropertyMap>({ propsValue }: { propsValue: StaticPropsValue<Props> }) {
	return { ...createMockActionContext<Props>({ propsValue }), auth };
}

function mockDelete() {
	return vi
		.spyOn(QdrantClient.prototype, 'delete')
		.mockResolvedValue({ operation_id: 1, status: 'completed' });
}

function runDelete({ getPointsBy, infosToGetPoint }: { getPointsBy: string; infosToGetPoint: Record<string, unknown> }) {
	return deletePoints.run(
		context<typeof deletePoints.props>({
			propsValue: { collectionName: 'docs', getPointsBy, infosToGetPoint },
		}),
	);
}

function jsonFile({ value }: { value: unknown }) {
	const data = Buffer.from(JSON.stringify(value));
	return { filename: 'embedding.json', extension: 'json', data, base64: data.toString('base64') };
}

describe('delete points', () => {
	it.each([
		['no filter values', {}],
		['two empty objects', { must: {}, must_not: {} }],
		['two empty texts', { must: '', must_not: '' }],
		['two null values', { must: null, must_not: null }],
		['rows without a key', { must: { '': '' }, must_not: { ' ': 'x' } }],
		['an excluded ID list that is empty', { must: {}, must_not: { ids: [] } }],
		['an excluded value list that is empty text', { must_not: { city: '[]' } }],
		['a list in place of the pairs', { must_not: ['a'] }],
		['text in place of the pairs', { must_not: 'abc' }],
	])('stops on %s', async (_name, infosToGetPoint) => {
		const remove = mockDelete();
		await expect(runDelete({ getPointsBy: 'Filtering', infosToGetPoint })).rejects.toThrow();
		expect(remove).not.toHaveBeenCalled();
	});

	it.each(['ids', 'IDs', 'Filter', 'filtering', ''])(
		'stops on the unknown Select Points By value "%s"',
		async (getPointsBy) => {
			const remove = mockDelete();
			await expect(
				runDelete({ getPointsBy, infosToGetPoint: { ids: '1', must: { city: 'London' } } }),
			).rejects.toThrow('Select Points By');
			expect(remove).not.toHaveBeenCalled();
		},
	);

	it('deletes by a filter with at least one condition', async () => {
		const remove = mockDelete();
		await runDelete({ getPointsBy: 'Filtering', infosToGetPoint: { must: { city: 'London' } } });
		await runDelete({ getPointsBy: 'Filtering', infosToGetPoint: { must_not: { city: 'London' } } });
		await runDelete({ getPointsBy: 'Filtering', infosToGetPoint: { must: { ids: [] } } });
		const condition = { key: 'city', match: { value: 'London' } };
		expect(remove.mock.calls).toEqual([
			['docs', { filter: { must: [condition], must_not: [] }, wait: true }],
			['docs', { filter: { must: [], must_not: [condition] }, wait: true }],
			['docs', { filter: { must: [{ has_id: [] }], must_not: [] }, wait: true }],
		]);
	});

	it('deletes by ID and treats an empty list as nothing to delete', async () => {
		const remove = mockDelete();
		await runDelete({ getPointsBy: 'Ids', infosToGetPoint: { ids: `1, ${UUID_A}` } });
		await runDelete({ getPointsBy: 'Ids', infosToGetPoint: { ids: '[]' } });
		expect(remove.mock.calls).toEqual([
			['docs', { points: [1, UUID_A] }],
			['docs', { points: [] }],
		]);
	});
});

describe('point IDs', () => {
	it.each([
		['1', [1]],
		['1, 2', [1, 2]],
		[UUID_A, [UUID_A]],
		[`"${UUID_A}"`, [UUID_A]],
		[`"${UUID_A}", "${UUID_B}"`, [UUID_A, UUID_B]],
		[`'${UUID_A}', '${UUID_B}'`, [UUID_A, UUID_B]],
		['"1", "2"', [1, 2]],
		[`["${UUID_A}", 2, "3"]`, [UUID_A, 2, 3]],
		['"[1, 2]"', [1, 2]],
		['1,,2,', [1, 2]],
		['[]', []],
	])('reads %s', (text, expected) => {
		expect(qdrantUtils.parsePointIds({ text })).toEqual(expected);
	});

	it.each(['', '  ', ',', '""', '[""]', undefined])('refuses %s', (text) => {
		expect(() => qdrantUtils.parsePointIds({ text })).toThrow('Enter at least one point ID.');
	});

	it('gets points by quoted IDs', async () => {
		const retrieve = vi.spyOn(QdrantClient.prototype, 'retrieve').mockResolvedValue([]);
		await getPoints.run(
			context<typeof getPoints.props>({
				propsValue: {
					collectionName: 'docs',
					getPointsBy: 'Ids',
					infosToGetPoint: { ids: `"${UUID_A}", "${UUID_B}"` },
				},
			}),
		);
		expect(retrieve).toHaveBeenCalledWith('docs', { ids: [UUID_A, UUID_B] });
	});
});

describe('payload filter', () => {
	it('keeps single values as they are', () => {
		expect(qdrantUtils.convertToFilter({ must: { city: 'London', year: 2024, typed: '2024', live: true } })).toEqual({
			must: [
				{ key: 'city', match: { value: 'London' } },
				{ key: 'year', match: { value: 2024 } },
				{ key: 'typed', match: { value: '2024' } },
				{ key: 'live', match: { value: true } },
			],
			must_not: [],
		});
	});

	it('reads the keys id and ids as point IDs', () => {
		expect(qdrantUtils.convertToFilter({ must: { id: '7' }, must_not: { IDS: `["${UUID_A}", "8"]` } })).toEqual({
			must: [{ has_id: [7] }],
			must_not: [{ has_id: [UUID_A, 8] }],
		});
	});

	it('sends lists in a form Qdrant accepts', () => {
		expect(
			qdrantUtils.convertToFilter({
				must: { city: ['London', 'Paris'], year: '[2024]', live: '[true]', mixed: ['a', 1, false], none: [] },
			}).must,
		).toEqual([
			{ key: 'city', match: { any: ['London', 'Paris'] } },
			{ key: 'year', match: { any: [2024] } },
			{ key: 'live', match: { value: true } },
			{
				should: [
					{ key: 'mixed', match: { any: ['a'] } },
					{ key: 'mixed', match: { any: [1] } },
					{ key: 'mixed', match: { value: false } },
				],
			},
			{ key: 'none', match: { any: [] } },
		]);
	});

	it('refuses a list that holds objects or nulls', () => {
		expect(() => qdrantUtils.convertToFilter({ must: { city: [null] } })).toThrow('"city"');
	});
});

describe('search points', () => {
	function runSearch({ negative }: { negative?: number[] }) {
		return searchPoints.run(
			context<typeof searchPoints.props>({
				propsValue: {
					collectionName: 'docs',
					vector: jsonFile({ value: [1, 2] }),
					negativeVector: negative ? jsonFile({ value: negative }) : undefined,
					must: undefined,
					must_not: undefined,
					limitResult: undefined,
				},
			}),
		);
	}

	it('moves the search away from the negative embedding', async () => {
		const search = vi.spyOn(QdrantClient.prototype, 'search').mockResolvedValue([]);
		await runSearch({});
		await runSearch({ negative: [3, 1] });
		expect(search.mock.calls.map(([, body]) => body.vector)).toEqual([[1, 2], [-1, 3]]);
	});

	it('stops when the sizes differ', async () => {
		await expect(runSearch({ negative: [1, 2, 3] })).rejects.toThrow('same number of dimensions');
	});
});

describe('add points', () => {
	function mockServer({ collections, aliases }: { collections: string[]; aliases: string[] }) {
		vi.spyOn(QdrantClient.prototype, 'getCollections').mockResolvedValue({
			collections: collections.map((name) => ({ name })),
		});
		vi.spyOn(QdrantClient.prototype, 'upsert').mockResolvedValue({ operation_id: 1, status: 'completed' });
		return {
			getAliases: vi.spyOn(QdrantClient.prototype, 'getAliases').mockResolvedValue({
				aliases: aliases.map((alias_name) => ({ alias_name, collection_name: 'docs_v2' })),
			}),
			create: vi.spyOn(QdrantClient.prototype, 'createCollection').mockResolvedValue(true),
		};
	}

	function runAdd() {
		return addPointsToCollection.run(
			context<typeof addPointsToCollection.props>({
				propsValue: {
					collectionName: 'docs',
					embeddings: jsonFile({ value: [[1, 2]] }),
					embeddingsIds: ['1'],
					distance: 'Cosine',
					payload: undefined,
					storage: 'Disk',
					newCollectionInfo: undefined,
				},
			}),
		);
	}

	it('writes through an alias instead of creating a collection', async () => {
		const { create } = mockServer({ collections: ['docs_v2'], aliases: ['docs'] });
		await runAdd();
		expect(create).not.toHaveBeenCalled();
	});

	it('does not look up aliases when the collection exists', async () => {
		const { create, getAliases } = mockServer({ collections: ['docs'], aliases: [] });
		await runAdd();
		expect(getAliases).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
	});

	it('creates the collection when neither exists', async () => {
		const { create } = mockServer({ collections: [], aliases: [] });
		await runAdd();
		expect(create).toHaveBeenCalledOnce();
	});
});
