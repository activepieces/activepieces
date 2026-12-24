export const feedUrlList = { normalizeFeedUrls };

function normalizeFeedUrls({ entries }: { entries: unknown[] }): NormalizedFeedUrls {
	const parsed = entries.map((entry) => ({ entry, url: feedUrlOf({ entry }) }));
	const urls = [
		...new Set(parsed.flatMap(({ url }) => (url === null ? [] : [url]))),
	];
	const rejected = parsed
		.filter(({ entry, url }) => url === null && !isBlank({ entry }))
		.map(({ entry }) => describeEntry({ entry }));
	return { urls, rejected };
}

function feedUrlOf({ entry }: { entry: unknown }): string | null {
	const raw = rawUrlOf({ entry });
	if (typeof raw !== 'string') {
		return null;
	}
	const trimmed = raw.trim();
	return trimmed.length > 0 ? trimmed : null;
}

function rawUrlOf({ entry }: { entry: unknown }): unknown {
	if (typeof entry !== 'object' || entry === null) {
		return entry;
	}
	if ('url' in entry && !isBlankValue({ value: entry.url })) {
		return entry.url;
	}
	if ('feed_url' in entry && !isBlankValue({ value: entry.feed_url })) {
		return entry.feed_url;
	}
	if ('url' in entry) {
		return entry.url;
	}
	return 'feed_url' in entry ? entry.feed_url : entry;
}

function isBlank({ entry }: { entry: unknown }): boolean {
	return isBlankValue({ value: rawUrlOf({ entry }) });
}

function isBlankValue({ value }: { value: unknown }): boolean {
	return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

function describeEntry({ entry }: { entry: unknown }): string {
	if (typeof entry === 'string') {
		return entry;
	}
	const json = JSON.stringify(entry);
	return json === undefined ? String(entry) : json;
}

type NormalizedFeedUrls = {
	urls: string[];
	rejected: string[];
};
