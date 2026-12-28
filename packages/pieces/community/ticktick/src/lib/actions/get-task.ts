import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { ticktickAuth } from '../auth';
import { tickTickApiCall } from '../common/client';
import { projectId, taskId } from '../common/props';
import { createTaskOutputSchema } from '../output-schemas';

export const getTaskAction = createAction({
	auth: ticktickAuth,
	name: 'get_task',
	outputSchema: createTaskOutputSchema,
	classification: 'READ',
	displayName: 'Get Task',
	description: 'Gets the details of a task.',
	audience: 'human',
	aiMetadata: {
		description:
			'Fetches the full details of a single TickTick task by its list (project) ID and task ID. Use when you already know both IDs and need the task data; to discover a task ID by title, use Find Task first. Read-only and idempotent.',
		idempotent: true,
	},
	props: {
		projectId: projectId({
			displayName: 'List',
			description: 'The list that holds the task.',
			required: true,
		}),
		taskId: taskId({
			displayName: 'Task',
			description: 'Shows the open tasks in the chosen list.',
			required: true,
		}),
	},
	async run(context) {
		const { projectId, taskId } = context.propsValue;

		const response = await tickTickApiCall({
			accessToken: context.auth.access_token,
			method: HttpMethod.GET,
			resourceUri: `/project/${projectId}/task/${taskId}`,
		});

		return response;
	},
});
