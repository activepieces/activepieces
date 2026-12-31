import { isNil } from '@activepieces/pieces-framework';

export function buildTemplateVariables({
	definitions,
	values,
}: {
	definitions: Record<string, TemplateVariable>;
	values: Record<string, unknown>;
}): Record<string, Record<string, unknown>> {
	const names = Object.keys(definitions);
	const unknownNames = Object.keys(values).filter((name) => !names.includes(name) && givenText(values[name]) !== undefined);
	if (unknownNames.length > 0) {
		throw new Error(
			`This template has no variable named ${quoted(unknownNames)}. ${
				names.length > 0 ? `Its variables are ${quoted(names)}.` : 'It has no variables.'
			} Open the step and select the template again.`,
		);
	}
	return Object.fromEntries(
		Object.entries(definitions).flatMap(([key, definition]): [string, Record<string, unknown>][] => {
			const variable = buildVariable({ name: key, definition, value: values[key] });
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
	if (isNil(width) && isNil(height)) {
		return undefined;
	}
	if (isNil(width) || isNil(height)) {
		throw new Error("Enter both Video Width and Video Height, or clear both to use the template's own size.");
	}
	const isFormDefault = width === 1280 && height === 720;
	if (isFormDefault && !isWidescreen(aspectRatio)) {
		return undefined;
	}
	return { width, height };
}

function buildVariable({
	name,
	definition,
	value,
}: {
	name: string;
	definition: TemplateVariable;
	value: unknown;
}): Record<string, unknown> | undefined {
	const given = givenText(value);

	if (definition.type === 'text') {
		const content = given ?? (definition.content || undefined);
		if (content === undefined) {
			throw new Error(`Enter a text for the template variable "${name}". The template has no saved text for it.`);
		}
		return { type: 'text', content };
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

function givenText(value: unknown): string | undefined {
	return isNil(value) || value === '' ? undefined : String(value);
}

function quoted(names: string[]): string {
	return names.map((name) => `"${name}"`).join(', ');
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
