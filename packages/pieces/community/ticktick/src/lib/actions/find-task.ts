import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ticktickAuth } from '../auth';
import { tickTickApiCall } from '../common/client';
import { projectId } from '../common/props';
import { findTaskOutputSchema } from '../output-schemas';

export const findTaskAction = createAction({
	auth: ticktickAuth,
	name: 'find_task',
	outputSchema: findTaskOutputSchema,
	classification: 'SEARCH',
	displayName: 'Find Task',
	description: 'Finds open tasks in a list by their title.',
	audience: 'human',
	aiMetadata: {
		description:
			"Searches the tasks in a TickTick list (project) for ones whose title matches a given string, with a match-type option for case-insensitive 'contains' (substring) or 'exact' matching. Use to resolve a task by name into its ID before getting, updating, completing, or deleting it. Requires the list ID and a title. Read-only and idempotent.",
		idempotent: true,
	},
	props: {
		projectId: projectId({
			displayName: 'List',
			description: 'The list to search in.',
			required: true,
		}),
		title: Property.ShortText({
			displayName: 'Title',
			description: 'The text to look for in task titles.',
			placeholder: 'e.g. Invoice',
			required: true,
		}),
		matchType: Property.StaticDropdown({
			displayName: 'Match Type',
			description: 'Upper and lower case are treated the same.',
			display: 'cards',
			required: true,
			options: {
				options: [
					{ label: 'Contains', value: 'contains', description: 'In the title' },
					{ label: 'Exact Match', value: 'exact', description: 'Whole title' },
				],
			},
			defaultValue: 'contains',
		}),
	},
	async run(context) {
		const { projectId, title, matchType } = context.propsValue;

		if (!projectId || !title) {
			return { found: false, result: [] };
		}

		const response = await tickTickApiCall<{
			tasks?: { id: string; title?: string }[];
		}>({
			accessToken: context.auth.access_token,
			method: HttpMethod.GET,
			resourceUri: `/project/${projectId}/data`,
		});

		const foundTasks = [];

		for (const task of response.tasks ?? []) {
			if (matchType === 'exact') {
				if ((task.title ?? '').toLowerCase() === title.toLowerCase()) {
					foundTasks.push(task);
				}
			} else {
				if ((task.title ?? '').toLowerCase().includes(title.toLowerCase())) {
					foundTasks.push(task);
				}
			}
		}
		return {
			found: foundTasks.length > 0,
			result: foundTasks,
		};
	},
});
