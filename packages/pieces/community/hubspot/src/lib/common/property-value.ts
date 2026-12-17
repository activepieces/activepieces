const ID_LIST_PROPERTIES = new Set(['hs_shared_user_ids', 'hs_shared_team_ids', 'hs_attributed_team_ids']);

function format<T>({ name, value }: { name: string; value: T }): T | string | undefined {
	if (Array.isArray(value)) {
		return value
			.flatMap((item) => (item === null || item === undefined ? [] : [String(item).trim()]))
			.filter((item) => item !== '')
			.join(';');
	}
	if (ID_LIST_PROPERTIES.has(name) && typeof value === 'string' && value.trim().startsWith('[')) {
		const ids = idsFromJsonText(value);
		if (ids === undefined) {
			return value;
		}
		return ids.length === 0 ? undefined : ids.join(';');
	}
	return value;
}

function idsFromJsonText(text: string): string[] | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return undefined;
	}
	if (!Array.isArray(parsed)) {
		return undefined;
	}
	const ids: string[] = [];
	for (const item of parsed) {
		if (item === null) {
			continue;
		}
		if (typeof item !== 'string' && typeof item !== 'number') {
			return undefined;
		}
		const id = String(item).trim();
		if (id !== '') {
			ids.push(id);
		}
	}
	return ids;
}

export const propertyValue = { format };
