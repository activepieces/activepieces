import { isNil } from '@activepieces/pieces-framework';

export function buildTemplateVariables({
	definitions,
	values,
}: {
	definitions: Record<string, TemplateVariable>;
	values: Record<string, unknown>;
}): Record<string, Record<string, unknown>> {
	return Object.fromEntries(
		Object.entries(definitions).flatMap(([key, definition]): [string, Record<string, unknown>][] => {
			const variable = buildVariable({ definition, value: values[key] });
			return variable === undefined ? [] : [[key, variable]];
		}),
	);
}

export function resolveDimension({
	width,
	height,
	aspectRatio,
}: {
	width?: number;
	height?: number;
	aspectRatio?: string | null;
}): { width: number; height: number } | undefined {
	if (isNil(width) || isNil(height)) {
		return undefined;
	}
	const isFormDefault = width === 1280 && height === 720;
	if (isFormDefault && !isWidescreen(aspectRatio)) {
		return undefined;
	}
	return { width, height };
}

function buildVariable({
	definition,
	value,
}: {
	definition: TemplateVariable;
	value: unknown;
}): Record<string, unknown> | undefined {
	const given = isNil(value) || value === '' ? undefined : String(value);

	if (definition.type === 'text') {
		const content = given ?? (definition.content || undefined);
		return content === undefined ? undefined : { type: 'text', content };
	}
	if (given === undefined) {
		return undefined;
	}
	switch (definition.type) {
		case 'image':
		case 'video':
		case 'audio':
			return { ...definition, asset: { type: 'url', url: given } };
		case 'character':
			return { type: 'character', avatar_id: given };
		case 'voice':
			return { type: 'voice', voice_id: given };
		default:
			return undefined;
	}
}

function isWidescreen(aspectRatio: string | null | undefined): boolean {
	const match = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/.exec(aspectRatio ?? '');
	if (match === null) {
		return false;
	}
	return Math.abs(Number(match[1]) / Number(match[2]) - 16 / 9) <= 0.01;
}

export type TemplateVariable = {
	type: string;
	content?: string | null;
	[key: string]: unknown;
};
