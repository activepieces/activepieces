import type { docs_v1, GoogleDocsApiError } from './types';

function escapeDriveQueryLiteral(value: string): string {
	return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function markdownToBatchRequests({
	markdown,
	baseIndex = 1,
	tabId,
	insideParagraph = false,
}: {
	markdown: string;
	baseIndex?: number;
	tabId?: string;
	insideParagraph?: boolean;
}): docs_v1.Schema$Request[] {
	const paragraphs = parseMarkdownLines(markdown.replace(/\r\n/g, '\n').split('\n'));
	const placed = placeParagraphs({ paragraphs, baseIndex });
	const endIndex = placed.length > 0 ? placed[placed.length - 1].endIndex : baseIndex;
	const resetStartIndex = insideParagraph && placed.length > 0 ? placed[0].endIndex : baseIndex;

	const inserts: docs_v1.Schema$Request[] = placed.map((paragraph) => ({
		insertText: { text: paragraph.text, location: { index: paragraph.startIndex, tabId } },
	}));
	const resetStyle: docs_v1.Schema$Request[] =
		resetStartIndex < endIndex
			? [
					{
						updateParagraphStyle: {
							range: { startIndex: resetStartIndex, endIndex, tabId },
							paragraphStyle: { namedStyleType: 'NORMAL_TEXT' },
							fields: 'namedStyleType',
						},
					},
					{ deleteParagraphBullets: { range: { startIndex: resetStartIndex, endIndex, tabId } } },
			  ]
			: [];
	const headings: docs_v1.Schema$Request[] = placed
		.filter((paragraph) => paragraph.headingLevel > 0)
		.map((paragraph) => ({
			updateParagraphStyle: {
				range: { startIndex: paragraph.startIndex, endIndex: paragraph.endIndex, tabId },
				paragraphStyle: { namedStyleType: `HEADING_${paragraph.headingLevel}` },
				fields: 'namedStyleType',
			},
		}));
	const bullets: docs_v1.Schema$Request[] = groupBulletRuns(placed)
		.reverse()
		.map((run) => ({
			createParagraphBullets: {
				range: { startIndex: run.startIndex, endIndex: run.endIndex, tabId },
				bulletPreset: 'BULLET_DISC_CIRCLE_SQUARE',
			},
		}));

	return [...inserts, ...resetStyle, ...headings, ...bullets];
}

function parseMarkdownLines(lines: string[]): MarkdownParagraph[] {
	const state = lines.reduce<{ inFence: boolean; indents: number[]; paragraphs: MarkdownParagraph[] }>(
		(acc, line) => {
			if (/^\s*```/.test(line)) {
				return { inFence: !acc.inFence, indents: [], paragraphs: [...acc.paragraphs, plainParagraph(line)] };
			}
			if (acc.inFence) {
				return { ...acc, paragraphs: [...acc.paragraphs, plainParagraph(line)] };
			}
			const headingMatch = /^(#{1,3})\s+(.*)$/.exec(line);
			if (headingMatch) {
				return {
					...acc,
					indents: [],
					paragraphs: [...acc.paragraphs, { text: headingMatch[2], headingLevel: headingMatch[1].length, bulletDepth: null }],
				};
			}
			const bulletMatch = /^([ \t]*)[-*+]\s+(.*)$/.exec(line);
			if (bulletMatch) {
				const indents = nextIndentStack({ indents: acc.indents, indent: bulletMatch[1].replace(/\t/g, '    ').length });
				return {
					...acc,
					indents,
					paragraphs: [...acc.paragraphs, { text: bulletMatch[2], headingLevel: 0, bulletDepth: indents.length - 1 }],
				};
			}
			return { ...acc, indents: [], paragraphs: [...acc.paragraphs, plainParagraph(line)] };
		},
		{ inFence: false, indents: [], paragraphs: [] }
	);
	return state.paragraphs;
}

function plainParagraph(text: string): MarkdownParagraph {
	return { text, headingLevel: 0, bulletDepth: null };
}

function nextIndentStack({ indents, indent }: { indents: number[]; indent: number }): number[] {
	const kept = indents.filter((existing) => existing <= indent);
	return kept.length > 0 && kept[kept.length - 1] === indent ? kept : [...kept, indent];
}

function placeParagraphs({ paragraphs, baseIndex }: { paragraphs: MarkdownParagraph[]; baseIndex: number }): PlacedParagraph[] {
	return paragraphs.reduce<PlacedParagraph[]>((placed, paragraph) => {
		const startIndex = placed.length > 0 ? placed[placed.length - 1].endIndex : baseIndex;
		const text = `${'\t'.repeat(paragraph.bulletDepth ?? 0)}${paragraph.text}\n`;
		return [...placed, { ...paragraph, text, startIndex, endIndex: startIndex + text.length }];
	}, []);
}

function groupBulletRuns(placed: PlacedParagraph[]): Array<{ startIndex: number; endIndex: number }> {
	return placed.reduce<Array<{ startIndex: number; endIndex: number }>>((runs, paragraph, index) => {
		if (paragraph.bulletDepth === null) {
			return runs;
		}
		const previousIsBullet = index > 0 && placed[index - 1].bulletDepth !== null;
		if (previousIsBullet && runs.length > 0) {
			const last = runs[runs.length - 1];
			return [...runs.slice(0, -1), { startIndex: last.startIndex, endIndex: paragraph.endIndex }];
		}
		return [...runs, { startIndex: paragraph.startIndex, endIndex: paragraph.endIndex }];
	}, []);
}

function findMergedCell({
	document,
	tableStartIndex,
	rowIndex,
	columnIndex,
}: {
	document: docs_v1.Schema$Document;
	tableStartIndex: number;
	rowIndex: number;
	columnIndex: number;
}): { rowSpan: number; columnSpan: number } | null {
	const table = (document.body?.content ?? []).find((element) => element.table && element.startIndex === tableStartIndex)?.table;
	const cells = (table?.tableRows ?? []).flatMap((row, headRow) =>
		(row.tableCells ?? []).map((cell, headColumn) => ({
			headRow,
			headColumn,
			rowSpan: cell.tableCellStyle?.rowSpan ?? 1,
			columnSpan: cell.tableCellStyle?.columnSpan ?? 1,
		}))
	);
	const covering = cells.find(
		(cell) =>
			(cell.rowSpan > 1 || cell.columnSpan > 1) &&
			rowIndex >= cell.headRow &&
			rowIndex < cell.headRow + cell.rowSpan &&
			columnIndex >= cell.headColumn &&
			columnIndex < cell.headColumn + cell.columnSpan
	);
	return covering ? { rowSpan: covering.rowSpan, columnSpan: covering.columnSpan } : null;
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

export const googleDocsUtils = { escapeDriveQueryLiteral, markdownToBatchRequests, findMergedCell, formatError };

type MarkdownParagraph = {
	text: string;
	headingLevel: number;
	bulletDepth: number | null;
};

type PlacedParagraph = MarkdownParagraph & {
	startIndex: number;
	endIndex: number;
};
