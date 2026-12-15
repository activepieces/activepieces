import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ticktickAuth } from '../auth';
import { tickTickApiCall } from '../common/client';
import { getProjectOutputSchema } from '../output-schemas';

export const getProjectAction = createAction({
	auth: ticktickAuth,
	name: 'get_project',
	outputSchema: getProjectOutputSchema,
	classification: 'READ',
	displayName: 'Get List',
	description: 'Gets the name, color and view settings of a list.',
	audience: 'human',
	aiMetadata: {
		description:
			'Fetches the details of a single TickTick task list (project) by its list ID. Use when you have a list ID and need its metadata. Read-only and idempotent.',
		idempotent: true,
	},
	props: {
		projectId: Property.ShortText({
			displayName: 'List ID',
			description: 'Open the list on ticktick.com; the ID follows #p/ in the URL.',
			placeholder: 'e.g. 6226ff9877acee87727f6bca',
			required: true,
		}),
	},
	async run(context) {
		const { projectId } = context.propsValue;

		const response = await tickTickApiCall({
			accessToken: context.auth.access_token,
			method: HttpMethod.GET,
			resourceUri: `/project/${projectId}`,
		});

		return response;
	},
});
