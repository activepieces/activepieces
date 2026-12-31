import type {
	QdrantCondition,
	QdrantEmbedding,
	QdrantEmbeddingsInput,
	QdrantFilter,
	QdrantPointId,
	QdrantPointsSelector,
} from './types';

function decodeEmbeddings({ data }: { data: Buffer }): Float32Array[] {
	const embeddings = toEmbeddingList({
		value: parseEmbeddings({ text: data.toString('utf-8') }),
	});

	if (embeddings.length === 0) throw new Error('Embeddings must contain one element minimum');

	return embeddings.map((embedding) =>
		typeof embedding === 'string'
			? new Float32Array(new Uint8Array(Buffer.from(embedding, 'base64')).buffer)
			: new Float32Array(embedding),
	);
}

function convertToFilter({
	must,
	must_not,
}: {
	must?: Record<string, unknown>;
	must_not?: Record<string, unknown>;
}): QdrantFilter {
	return {
		must: toConditions({ fields: must }),
		must_not: toConditions({ fields: must_not }),
	};
}

function convertToDeleteFilter({
	must,
	must_not,
}: {
	must?: Record<string, unknown>;
	must_not?: Record<string, unknown>;
}): QdrantFilter {
	const isNarrowed =
		toFilledRows({ fields: must }).length > 0 ||
		toFilledRows({ fields: must_not }).some(([, value]) => !isEmptyList(value));
	if (!isNarrowed) {
		throw new Error(
			'Fill in Must Have or Must Not Have. An empty filter would delete every point in the collection, so nothing was deleted.',
		);
	}
	return convertToFilter({ must, must_not });
}

function parseEmbeddings({ text }: { text: string }): QdrantEmbeddingsInput {
	if (text[0] === '[') {
		try {
			return JSON.parse(text);
		} catch {
			return text;
		}
	}
	return text;
}

function toEmbeddingList({ value }: { value: QdrantEmbeddingsInput }): QdrantEmbedding[] {
	if (typeof value === 'string') {
		return value.length === 0 ? [] : [value];
	}
	const [first] = value;
	if (typeof first === 'number' || (typeof first === 'string' && first.length === 1)) {
		return [value.map(Number)];
	}
	return value.map((embedding) => (typeof embedding === 'number' ? [embedding] : embedding));
}

function toConditions({ fields }: { fields?: Record<string, unknown> }): QdrantCondition[] {
	return Object.entries(fields ?? {}).flatMap(([key, rawValue]): QdrantCondition[] => {
		const value = parseFilterValue({ value: rawValue });

		if (['id', 'ids'].includes(key.toLocaleLowerCase())) {
			return [
				{ has_id: (value instanceof Array ? value : [value]).map((id) => parsePointId({ id })) },
			];
		}

		if (value instanceof Array) {
			return [toListCondition({ key, values: value })];
		}

		return [{ key, match: { value } }];
	});
}

function toListCondition({ key, values }: { key: string; values: unknown[] }): QdrantCondition {
	const texts = values.filter((value) => typeof value === 'string');
	const numbers = values.filter((value) => typeof value === 'number');
	const booleans = values.filter((value) => typeof value === 'boolean');
	if (texts.length + numbers.length + booleans.length !== values.length) {
		throw new Error(`The list for "${key}" can only hold text, whole numbers and true or false.`);
	}
	const conditions: QdrantCondition[] = [
		...(texts.length > 0 || values.length === 0 ? [{ key, match: { any: texts } }] : []),
		...(numbers.length > 0 ? [{ key, match: { any: numbers } }] : []),
		...[...new Set(booleans)].map((value) => ({ key, match: { value } })),
	];
	return conditions.length === 1 ? conditions[0] : { should: conditions };
}

function toFilledRows({ fields }: { fields: unknown }): [string, unknown][] {
	if (fields === undefined || fields === null || fields === '') {
		return [];
	}
	if (typeof fields !== 'object' || Array.isArray(fields)) {
		throw new Error('Must Have and Must Not Have need key and value pairs. Nothing was deleted.');
	}
	return Object.entries(fields).filter(([key]) => key.trim().length > 0);
}

function isEmptyList(value: unknown): boolean {
	const parsed = parseFilterValue({ value });
	return Array.isArray(parsed) && parsed.length === 0;
}

function unquote({ text }: { text: string }): string {
	return text.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
}

function parsePointId({ id }: { id: unknown }): QdrantPointId {
	const text = typeof id === 'string' ? unquote({ text: id }) : id;
	const value = typeof text === 'string' && /^\d+$/.test(text) ? Number(text) : text;
	if (typeof value === 'string') {
		return value;
	}
	if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
		return value;
	}
	throw new Error(
		`Point ID ${String(id)} is invalid: use a UUID string or an unsigned integer up to ${
			Number.MAX_SAFE_INTEGER
		}.`,
	);
}

function tryParseJson({ text }: { text: string }): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function splitPointIds({ text }: { text: string }): unknown[] {
	const parsed = tryParseJson({ text });
	if (Array.isArray(parsed)) {
		return parsed;
	}
	if (typeof parsed === 'string') {
		return splitPointIds({ text: parsed });
	}
	return text.split(',');
}

function parsePointIds({ text }: { text: unknown }): QdrantPointId[] {
	const ids = splitPointIds({ text: String(text ?? '') });
	const filledIds = ids.filter(
		(id) => !(typeof id === 'string' && unquote({ text: id }).length === 0),
	);
	if (ids.length > 0 && filledIds.length === 0) {
		throw new Error('Enter at least one point ID.');
	}
	return filledIds.map((id) => parsePointId({ id }));
}

function pointsSelector({
	pointIds,
	filter,
}: {
	pointIds?: unknown[];
	filter?: Record<string, unknown>;
}): QdrantPointsSelector {
	if (pointIds !== undefined && pointIds.length > 0) {
		if (filter !== undefined) {
			throw new Error(EXACTLY_ONE_SELECTOR);
		}
		return { points: pointIds.map((id) => parsePointId({ id })) };
	}
	if (filter === undefined) {
		throw new Error(EXACTLY_ONE_SELECTOR);
	}
	return { filter };
}

function requireItems<T>({ items, propName }: { items: T[]; propName: string }): T[] {
	if (items.length === 0) {
		throw new Error(`${propName} must contain at least one item.`);
	}
	return items;
}

function parseFilterValue({ value }: { value: unknown }): unknown {
	if (typeof value === 'string' && ['{', '['].includes(value[0])) {
		try {
			return JSON.parse(value);
		} catch {
			return value;
		}
	}
	return value;
}

export const qdrantUtils = {
	decodeEmbeddings,
	convertToFilter,
	convertToDeleteFilter,
	parsePointId,
	parsePointIds,
	pointsSelector,
	requireItems,
};

const EXACTLY_ONE_SELECTOR = 'Provide exactly one of Point IDs or Filter.';
