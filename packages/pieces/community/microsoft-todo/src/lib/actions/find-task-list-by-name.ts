import { Property, createAction, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { microsoftToDoAuth } from '../auth';
import { PageCollection } from '@microsoft/microsoft-graph-client';
import { createTodoClient } from '../common';
import { TodoTaskList } from '@microsoft/microsoft-graph-types';
import { findTaskListByNameOutputSchema } from '../output-schemas';

export const findTaskListByNameAction = createAction({
	auth: microsoftToDoAuth,
	name: 'find_task_list_by_name',
	outputSchema: findTaskListByNameOutputSchema,
	classification: 'SEARCH',
	displayName: 'Find Task List',
	description: 'Finds task lists whose name matches the text.',
	audience: 'human',
	aiMetadata: { description: 'Search the authenticated user\'s Microsoft To Do task lists by display name and return all matches. The match mode is configurable — contains (default), starts-with, or exact — so you can do a loose lookup or pin down one list. Use to resolve a list id from a name before acting on it. Read-only and idempotent.', idempotent: true },
	props: {
		name: Property.ShortText({
			displayName: 'Name',
			description: 'Text to look for in list names.',
			placeholder: 'Groceries',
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
		{ key: 'search', display: 'section', label: 'Search', icon: 'filter', props: ['name', 'match_type'] },
	],
	async run(context) {
		const { auth, propsValue } = context;
		const { name, match_type } = propsValue;
		const escapedName = name.replace(/'/g, "''");

		let filterString = '';
		switch (match_type) {
			case 'startsWith':
				filterString = `startsWith(displayName, '${escapedName}')`;
				break;
			case 'exact':
				filterString = `displayName eq '${escapedName}'`;
				break;
			case 'contains':
			default:
				filterString = `contains(displayName, '${escapedName}')`;
				break;
		}

		const client = createTodoClient(auth);

		const result = [];

		let response: PageCollection = await client.api('/me/todo/lists').filter(filterString).get();

		while (response.value.length > 0) {
			for (const list of response.value as TodoTaskList[]) {
				result.push(list);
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
