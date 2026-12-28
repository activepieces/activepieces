function parse(value: unknown): string[] | undefined {
	if (value === undefined || value === null) {
		return undefined;
	}
	if (Array.isArray(value)) {
		return toNames(value);
	}
	if (typeof value !== 'string') {
		throw invalid(value);
	}
	if (value.trim() === '') {
		return undefined;
	}
	return textToNames(value);
}

function textToNames(text: string): string[] {
	const trimmed = text.trim();
	if (trimmed === '') {
		return [];
	}
	if (trimmed.startsWith('{')) {
		throw invalid(text);
	}
	if (trimmed.startsWith('[')) {
		const parsed = safeJsonParse(trimmed);
		if (!Array.isArray(parsed)) {
			throw invalid(text);
		}
		return toNames(parsed);
	}
	return splitNames(trimmed);
}

function splitNames(text: string): string[] {
	return text
		.split(/[,;\s]/)
		.map((name) => name.trim())
		.filter((name) => name !== '');
}

function toNames(values: unknown[]): string[] {
	return values.flatMap((item) => {
		if (item === null || item === undefined) {
			return [];
		}
		if (typeof item === 'number') {
			return [String(item)];
		}
		if (typeof item !== 'string') {
			throw invalid(values);
		}
		return textToNames(item);
	});
}

function safeJsonParse(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function invalid(value: unknown): Error {
	return new Error(
		`Additional Properties to Retrieve must be a list of HubSpot property names, a JSON array, or a list separated by commas, semicolons, spaces or new lines. Provided: ${JSON.stringify(value)}`,
	);
}

export const propertyList = { parse };
