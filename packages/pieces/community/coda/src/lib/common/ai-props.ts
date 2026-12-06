import { Property } from '@activepieces/pieces-framework';

function docId() {
	return Property.ShortText({
		displayName: 'Doc ID or Link',
		description: 'The doc\'s ID or browser link. Use List Docs to find it.',
		placeholder: 'AbC123xyZ or https://coda.io/d/…',
		required: true,
	});
}

function tableIdOrName() {
	return Property.ShortText({
		displayName: 'Table ID or Name',
		description: 'The table ID (grid-… or table-…) or its exact name. IDs are safer.',
		placeholder: 'grid-AbC123 or Tasks',
		required: true,
	});
}

function rowIdOrName() {
	return Property.ShortText({
		displayName: 'Row ID or Name',
		description: 'The row ID (i-…) or display-column value; Coda picks one if several match.',
		placeholder: 'i-AbC123',
		required: true,
	});
}

function pageIdOrName() {
	return Property.ShortText({
		displayName: 'Page ID or Name',
		description: 'The page ID (canvas-…) or its exact name. Use List Pages to find it.',
		placeholder: 'canvas-AbC123 or Roadmap',
		required: true,
	});
}

function limit({ max, defaultValue }: { max: number; defaultValue: number }) {
	return Property.Number({
		displayName: 'Limit',
		description: `How many items to return in this page, up to ${max}.`,
		required: false,
		defaultValue,
	});
}

function pageToken() {
	return Property.ShortText({
		displayName: 'Page Token',
		description: 'Empty for the first page; for the next, use the last Next Page Token.',
		required: false,
		advanced: true,
	});
}

function waitForCompletion() {
	return Property.Checkbox({
		displayName: 'Wait for Coda to Apply',
		description: 'Waits up to 30 seconds for Coda to apply the change. If slower, Completed is false.',
		required: false,
		advanced: true,
		defaultValue: true,
	});
}

function contentFormat() {
	return Property.StaticDropdown({
		displayName: 'Content Format',
		required: false,
		defaultValue: 'markdown',
		display: 'cards',
		options: {
			disabled: false,
			options: [
				{ label: 'Markdown', value: 'markdown', description: 'Simple', icon: 'markdown' },
				{ label: 'HTML', value: 'html', description: 'Styled', icon: 'code' },
			],
		},
	});
}

export const codaProps = {
	docId,
	tableIdOrName,
	rowIdOrName,
	pageIdOrName,
	limit,
	pageToken,
	waitForCompletion,
	contentFormat,
};
