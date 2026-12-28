import type { docs_v1, GoogleDocsApiError } from './types';

function escapeDriveQueryLiteral(value: string): string {
	return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function markdownToBatchRequests({ markdown, baseIndex = 1 }: { markdown: string; baseIndex?: number }): docs_v1.Schema$Request[] {
	const lines = markdown.replace(/\r\n/g, '\n').split('\n');
	const requests: docs_v1.Schema$Request[] = [];
	const bulletRanges: Array<{ startIndex: number; endIndex: number }> = [];
	let cursor = baseIndex;

	for (const line of lines) {
		const headingMatch = /^(#{1,3})\s+(.*)$/.exec(line);
		const bulletMatch = /^\s*[-*+]\s+(.*)$/.exec(line);

		let textToInsert = line;
		let headingLevel = 0;
		let isBullet = false;
		if (headingMatch) {
			headingLevel = headingMatch[1].length;
			textToInsert = headingMatch[2];
		} else if (bulletMatch) {
			isBullet = true;
			textToInsert = bulletMatch[1];
		}

		requests.push({ insertText: { text: textToInsert + '\n', location: { index: cursor } } });
		const paragraphStart = cursor;
		const paragraphEnd = cursor + textToInsert.length + 1;

		if (headingLevel > 0) {
			requests.push({
				updateParagraphStyle: {
					range: { startIndex: paragraphStart, endIndex: paragraphEnd },
					paragraphStyle: { namedStyleType: `HEADING_${headingLevel}` },
					fields: 'namedStyleType',
				},
			});
		}
		if (isBullet) {
			bulletRanges.push({ startIndex: paragraphStart, endIndex: paragraphEnd });
		}

		cursor = paragraphEnd;
	}

	for (const range of bulletRanges) {
		requests.push({
			createParagraphBullets: { range, bulletPreset: 'BULLET_DISC_CIRCLE_SQUARE' },
		});
	}

	return requests;
}

function formatError({ error, action }: { error: unknown; action: string }): string {
	const details: GoogleDocsApiError = typeof error === 'object' && error !== null ? error : {};
	const status = details.response?.status ?? details.code;
	const apiMessage = details.response?.data?.error?.message ?? details.message;
	const suffix = apiMessage ? ` ${apiMessage}` : '';
	if (status === 400) return `Invalid request trying to ${action} the document (400) — often a bad index or range.${suffix}`;
	if (status === 403) return `Permission denied trying to ${action} the document (403) — check the connection has access.${suffix}`;
	if (status === 404) return `Document not found trying to ${action} (404) — verify the document ID.${suffix}`;
	if (status === 429) return `Rate limit exceeded trying to ${action} the document (429) — retry later.${suffix}`;
	return `Failed to ${action} the document${status ? ` (${status})` : ''}:${suffix || ' unknown error'}`;
}

export const googleDocsUtils = { escapeDriveQueryLiteral, markdownToBatchRequests, formatError };
