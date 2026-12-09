import { Property } from '@activepieces/pieces-framework';

function projectId({ displayName = 'Project ID', description }: { displayName?: string; description?: string } = {}) {
	return Property.ShortText({
		displayName,
		description: description ?? 'Project ID or link, from List Projects or List My Recent Projects.',
		placeholder: 'https://www.taskade.com/d/…',
		required: true,
	});
}

function taskId({ displayName = 'Task ID', description, required = true }: { displayName?: string; description?: string; required?: boolean } = {}) {
	return Property.ShortText({
		displayName,
		description: description ?? 'Task ID, from List Tasks or Find Tasks.',
		required,
	});
}

function folderId({ description }: { description?: string } = {}) {
	return Property.ShortText({
		displayName: 'Workspace or Folder ID',
		description: description ?? 'A folder from List Folders, or a workspace from List Workspaces.',
		required: true,
	});
}

function agentId() {
	return Property.ShortText({
		displayName: 'Agent ID',
		description: 'Get it from List AI Agents.',
		required: true,
	});
}

function limit({ max, defaultValue }: { max: number; defaultValue: number }) {
	return Property.Number({
		displayName: 'Limit',
		description: `Most items to return, from 1 to ${max}. Default ${defaultValue}.`,
		required: false,
		defaultValue,
	});
}

function page() {
	return Property.Number({
		displayName: 'Page',
		description: 'Start at 1. For more, pass nextPage from the previous result.',
		required: false,
		advanced: true,
		defaultValue: 1,
	});
}

function format() {
	return Property.StaticDropdown({
		displayName: 'Text Format',
		description: 'How Taskade reads the text.',
		required: false,
		defaultValue: 'text/markdown',
		options: {
			disabled: false,
			options: [
				{ label: 'Markdown', value: 'text/markdown' },
				{ label: 'Plain text', value: 'text/plain' },
			],
		},
	});
}

export const taskadeAiProps = { projectId, taskId, folderId, agentId, limit, page, format };
