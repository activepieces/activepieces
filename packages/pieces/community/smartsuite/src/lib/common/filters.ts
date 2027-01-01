import { TableStucture } from '.';

const NUMBER_TYPES = [
	'numberfield',
	'currencyfield',
	'percentfield',
	'numbersliderfield',
	'percentcompletefield',
	'ratingfield',
	'votefield',
	'countfield',
	'rollupfield',
	'autonumberfield',
	'durationfield',
	'timefield',
];
const LIST_TYPES = ['multipleselectfield', 'tagsfield', 'linkedrecordfield', 'userfield'];
const DATE_TYPES = ['datefield', 'duedatefield'];

function equals({ tableSchema, slug, value }: { tableSchema: TableStucture[]; slug: string; value: string }): RecordFilter {
	const fieldType = typeOf({ tableSchema, slug });
	const day = /^\d{4}-\d{2}-\d{2}/.exec(value.trim())?.[0];
	if (DATE_TYPES.includes(fieldType) && day) {
		const exactDay = { date_mode: 'exact_date', date_mode_value: day };
		return {
			operator: 'and',
			fields: [
				{ field: slug, comparison: 'is_on_or_after', value: exactDay },
				{ field: slug, comparison: 'is_on_or_before', value: exactDay },
			],
		};
	}
	return {
		operator: 'and',
		fields: [{ field: slug, comparison: comparisonOf({ fieldType }), value: listIfNeeded({ tableSchema, slug, value }) }],
	};
}

function listIfNeeded({ tableSchema, slug, value }: { tableSchema: TableStucture[]; slug: string; value: string }): string | string[] {
	return LIST_TYPES.includes(typeOf({ tableSchema, slug })) ? [value] : value;
}

function comparisonOf({ fieldType }: { fieldType: string }): string {
	if (NUMBER_TYPES.includes(fieldType)) {
		return 'is_equal_to';
	}
	return LIST_TYPES.includes(fieldType) ? 'has_any_of' : 'is';
}

function typeOf({ tableSchema, slug }: { tableSchema: TableStucture[]; slug: string }): string {
	return tableSchema.find((field) => field.slug === slug)?.field_type ?? '';
}

export const smartSuiteFilters = { equals, listIfNeeded };

export type RecordFilter = {
	operator: 'and';
	fields: { field: string; comparison: string; value: unknown }[];
};
