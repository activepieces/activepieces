import { Property, createAction, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { getTaskListsDropdown, createTodoClient } from '../common';
import { microsoftToDoAuth } from '../auth';
import { PageCollection } from '@microsoft/microsoft-graph-client';

import { TodoTask } from '@microsoft/microsoft-graph-types';
import { findTaskByTitleOutputSchema } from '../output-schemas';

export const findTaskByTitleAction = createAction({
	auth: microsoftToDoAuth,
	name: 'find_task_by_title',
	outputSchema: findTaskByTitleOutputSchema,
	classification: 'SEARCH',
	displayName: 'Find Task',
	description: 'Finds tasks whose title matches the text.',
	audience: 'human',
	aiMetadata: { description: 'Search a specific Microsoft To Do task list for tasks whose title matches the given text and return all matches. The match mode is configurable — contains (default), starts-with, or exact. Use to resolve a task id from its title before reading, updating, completing, or deleting it. Requires a task list id; read-only and idempotent.', idempotent: true },
	props: {
		task_list_id: Property.Dropdown({
   auth: microsoftToDoAuth,
			displayName: 'Task List',
			description: 'The list to search.',
			required: true,
			refreshers: [],
			options: async ({ auth }) => {
				if (!(auth as OAuth2PropertyValue)?.access_token) {
					return { disabled: true, placeholder: 'Connect your account first', options: [] };
				}
				return await getTaskListsDropdown(auth as OAuth2PropertyValue);
			},
		}),
		title: Property.ShortText({
			displayName: 'Title',
			description: 'Text to look for in task titles.',
			placeholder: 'groceries',
			required: true,
		}),

		match_type: Property.StaticDropdown({
			displayName: 'Match Type',
			required: false,
			defaultValue: 'contains',
			options: {
				options: [
					{ label: 'Contains', value: 'contains' },
					{ label: 'Starts With', value: 'startsWith' },
					{ label: 'Exact Match', value: 'exact' },
				],
			},
		}),
	},
	propertyGroups: [
		{ key: 'list', display: 'section', label: 'List to Search', icon: 'inbox', props: ['task_list_id'] },
		{ key: 'search', display: 'section', label: 'Search', icon: 'filter', props: ['title', 'match_type'] },
	],
	async run(context) {
		const { auth, propsValue } = context;
		const { title, task_list_id, match_type } = propsValue;

		const client = createTodoClient(auth);
		const escapedTitle = title.replace(/'/g, "''");

		let titleFilterString = '';
		switch (match_type) {
			case 'startsWith':
				titleFilterString = `startsWith(title, '${escapedTitle}')`;
				break;
			case 'exact':
				titleFilterString = `title eq '${escapedTitle}'`;
				break;
			case 'contains':
			default:
				titleFilterString = `contains(title, '${escapedTitle}')`;
				break;
		}

		const result = [];

		let response: PageCollection = await client
			.api(`/me/todo/lists/${task_list_id}/tasks`)
			.filter(titleFilterString)
			.get();

		while (response.value.length > 0) {
			for (const task of response.value as TodoTask[]) {
				result.push(task);
			}
			if (response['@odata.nextLink']) {
				response = await client.api(response['@odata.nextLink']).get();
			} else {
				break;
			}
		}

		return result;
	},
});
